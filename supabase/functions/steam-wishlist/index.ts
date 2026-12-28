const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = (path: string, init: RequestInit = {}) => fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'content-type': 'application/json', ...(init.headers || {}) } });
const UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36', 'accept-language': 'es,en;q=0.8' };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const errs: string[] = [];
const get = async (url: string, as: 'json' | 'text' = 'json', tries = 4): Promise<any> => {
  const r = await fetch(url, { headers: url.includes('cheapshark') ? { 'user-agent': 'panel-precios/1.0' } : UA });
  if (r.status === 429 && tries > 1) { await sleep(Math.min(+(r.headers.get('retry-after') || 0) * 1000 || 4000, 10000)); return get(url, as, tries - 1); }
  if (!r.ok) throw new Error(`${r.status} ${url.slice(0, 90)}`);
  return as === 'json' ? r.json() : r.text();
};
const soft = (d: any) => (e: Error) => { errs.push(e.message); return d; };

async function resolveId(user: string): Promise<string> {
  if (/^\d{17}$/.test(user)) return user;
  const x = await get(`https://steamcommunity.com/id/${encodeURIComponent(user)}?xml=1`, 'text');
  const m = x.match(/<steamID64>(\d+)<\/steamID64>/);
  if (!m) throw new Error('usuario de Steam no encontrado');
  return m[1];
}

// prev: datos de la corrida anterior; solo se consulta CheapShark para juegos nuevos o si pasaron 3 h
async function build(ids: number[], prev: Map<number, any>, stale: boolean) {
  const games: any[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const input = { ids: ids.slice(i, i + 100).map(appid => ({ appid })), context: { language: 'spanish', country_code: 'PY' }, data_request: { include_assets: true, include_all_purchase_options: false } };
    const r = await get(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`);
    for (const s of r.response?.store_items || []) {
      if (!s.name) continue; // retirado de Steam o inexistente
      const p = s.best_purchase_option, a = s.assets;
      const asset = (file?: string) => a?.asset_url_format && file ? 'https://shared.akamai.steamstatic.com/store_item_assets/' + a.asset_url_format.replace('${FILENAME}', file) : '';
      games.push({
        id: s.appid, name: s.name,
        img: asset(a?.small_capsule) || `https://cdn.akamai.steamstatic.com/steam/apps/${s.appid}/capsule_231x87.jpg`,
        header: asset(a?.header) || undefined,
        usd: p?.final_price_in_cents != null ? +p.final_price_in_cents / 100 : null,
        off: p?.discount_pct || 0,
        free: !!s.is_free,
      });
    }
  }
  const todo = games.filter(g => stale || !prev.has(g.id));
  for (const g of games) if (!todo.includes(g)) { const o = prev.get(g.id); if (o?.best) g.best = o.best; if (o?.low) g.low = o.low; }
  if (todo.length) {
    const stores = Object.fromEntries((await get('https://www.cheapshark.com/api/1.0/stores').catch(soft([]))).map((s: any) => [s.storeID, s.storeName]));
    const csId: Record<string, any> = {};
    for (const g of todo.slice(0, 120)) {
      const title = encodeURIComponent(g.name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/)[0]);
      const hit = await get(`https://www.cheapshark.com/api/1.0/games?title=${title}&steamAppID=${g.id}&limit=60`).catch(soft([]));
      const m = hit.find((h: any) => +h.steamAppID === g.id);
      if (m) csId[m.gameID] = g;
      await sleep(450);
    }
    const csIds = Object.keys(csId);
    for (let i = 0; i < csIds.length; i += 25) {
      const info = await get(`https://www.cheapshark.com/api/1.0/games?ids=${csIds.slice(i, i + 25).join(',')}`).catch(soft({}));
      for (const [gid, v] of Object.entries<any>(info)) {
        const { deals = [], cheapestPriceEver: low } = v;
        if (low?.price) csId[gid].low = { usd: +low.price, date: new Date(low.date * 1000).toISOString().slice(0, 10) };
        const best = deals.filter((d: any) => d.storeID !== '1').sort((a: any, b: any) => a.price - b.price)[0];
        if (best) csId[gid].best = { usd: +best.price, store: stores[best.storeID] || 'Otra', url: `https://www.cheapshark.com/redirect?dealID=${best.dealID}` };
      }
      await sleep(500);
    }
  }
  return { at: new Date().toISOString(), ids, games };
}

const cached = async (key: string) => {
  const [c] = await (await db(`steam_cache?key=eq.${encodeURIComponent(key)}&select=data,at`)).json().catch(() => []);
  return { c, fresh: !!c && Date.now() - new Date(c.at).getTime() < 3 * 36e5 };
};
const save = (key: string, data: unknown, at: string) => db('steam_cache?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ key, data, at }) });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    const q = new URL(req.url).searchParams;
    // ?app=ID: un solo juego, para la ficha que abre un enlace compartido (no depende de la lista de nadie).
    const app = q.get('app');
    if (app != null) {
      if (!/^[1-9]\d{0,8}$/.test(app)) return json({ error: 'juego inválido' }, 400);
      const { c, fresh } = await cached('app:' + app);
      if (fresh) return json(c.data);
      const data = await build([+app], new Map(), true);
      if (!data.games.length) return json({ error: 'juego no encontrado' }, 404);
      await save('app:' + app, data, data.at);
      return json(data);
    }
    const user = (q.get('user') || '').trim().toLowerCase();
    if (!/^[a-z0-9_\-]{2,64}$/.test(user)) return json({ error: 'usuario inválido' }, 400);
    const key = 'wl:' + user;
    const { c, fresh } = await cached(key);
    // La lista de ids es una sola llamada: si cambió (agregaste o sacaste un juego), se rehace al instante
    const wl = await get(`https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${await resolveId(user)}`);
    const ids: number[] = (wl.response?.items || []).map((i: any) => i.appid);
    if (!ids.length) throw new Error('lista vacía o privada');
    const same = c?.data?.ids && c.data.ids.length === ids.length && ids.every((i: number) => c.data.ids.includes(i));
    if (fresh && same) return json(c.data);
    const prev = new Map<number, any>((c?.data?.games || []).map((g: any) => [g.id, g]));
    const data = await build(ids, prev, !fresh);
    await save(key, data, fresh ? c.at : data.at);
    return json(data);
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
});
