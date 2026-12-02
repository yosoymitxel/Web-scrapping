// Chequeo diario de las tiendas del buscador de productos (función products de Supabase, modo debug).
// Escribe data/stores-health.json y, si una tienda que andaba deja de responder, lo deja en
// health-report.md para que el workflow abra o actualice un issue.
import { readFile, writeFile } from 'node:fs/promises';

const API = 'https://uxhftljmnljmtyynzyie.supabase.co/functions/v1/products?debug=1&q=';
const QUERIES = ['tv', 'mouse']; // dos búsquedas: una tienda sin "tv" no cuenta como caída
const FILE = 'data/stores-health.json';
// Bloqueadas hace tiempo: se muestran en el Panel, pero no abren ni mantienen abierto el issue.
const KNOWN_BLOCKED = new Set(['Tupi']);

export const classify = results => {
  const ok = results.some(r => r && !r.error && r.n > 0);
  if (ok) return { status: 'ok', detail: Math.max(...results.map(r => r?.n || 0)) + ' productos' };
  const errors = results.map(r => r?.error).filter(Boolean);
  if (!errors.length) return { status: 'empty', detail: 'respondió sin productos' };
  const blocked = errors.some(e => /\b(403|429|503)\b|challenge|cloudflare|just a moment/i.test(e));
  return { status: blocked ? 'blocked' : 'error', detail: errors[0].slice(0, 120) };
};

const main = async () => {
  const previous = JSON.parse(await readFile(FILE, 'utf8').catch(() => '{}'));
  const runs = [];
  for (const q of QUERIES) {
    const r = await fetch(API + encodeURIComponent(q), { signal: AbortSignal.timeout(150000) });
    if (!r.ok) throw new Error('products HTTP ' + r.status);
    runs.push(await r.json());
  }
  const names = [...new Set(runs.flatMap(run => Object.keys(run)))];
  const now = new Date().toISOString();
  const stores = {};
  for (const name of names) {
    const result = classify(runs.map(run => run[name]));
    const before = previous.stores?.[name];
    stores[name] = { ...result, since: before?.status === result.status ? before.since : now };
  }
  await writeFile(FILE, JSON.stringify({ checkedAt: now, stores }, null, 1) + '\n');

  const label = { ok: 'responde', empty: 'sin productos', blocked: 'bloquea (403/Cloudflare)', error: 'falla' };
  const down = Object.entries(stores).filter(([, s]) => s.status !== 'ok');
  const newlyDown = down.filter(([name]) => !KNOWN_BLOCKED.has(name) && (previous.stores?.[name]?.status || 'ok') === 'ok');
  const watchedDown = down.filter(([name]) => !KNOWN_BLOCKED.has(name));
  const back = Object.entries(stores).filter(([name, s]) => s.status === 'ok' && previous.stores?.[name] && previous.stores[name].status !== 'ok');
  const table = ['| Tienda | Estado | Detalle | Desde |', '|---|---|---|---|',
    ...Object.entries(stores).sort((a, b) => a[1].status.localeCompare(b[1].status) || a[0].localeCompare(b[0], 'es'))
      .map(([name, s]) => `| ${name} | ${label[s.status]} | ${s.detail.replace(/\|/g, '/')} | ${s.since.slice(0, 10)} |`)].join('\n');
  console.log(table);
  const summary = [
    newlyDown.length ? `Dejaron de responder: ${newlyDown.map(([n]) => n).join(', ')}.` : '',
    back.length ? `Volvieron: ${back.map(([n]) => n).join(', ')}.` : '',
    `Sin respuesta automática hoy: ${down.length ? down.map(([n]) => n).join(', ') : 'ninguna'}.`,
  ].filter(Boolean).join('\n');
  await writeFile('health-report.md', `${summary}\n\nChequeo del ${now.slice(0, 16).replace('T', ' ')} UTC (búsquedas: ${QUERIES.join(', ')}). En el Panel estas tiendas pasan a "Sin respuesta automática" con su enlace.\n\n${table}\n`);
  // Salidas para el workflow: abrir issue solo si hay caídas nuevas; cerrarlo si todo volvió.
  const out = process.env.GITHUB_OUTPUT;
  if (out) await writeFile(out, `newly_down=${newlyDown.length}\ndown=${watchedDown.length}\n`, { flag: 'a' });
};

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
