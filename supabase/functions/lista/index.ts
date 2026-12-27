// GET ?k=TOKEN → la lista compartida en texto. Usa la clave pública: no puede leer más que lista_compartida().
import { listaTexto } from './lista-texto.mjs';

const RPC = Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/lista_compartida';
const KEY = 'sb_publishable_-SUBO7VrZiXyeWFRoXzZ9Q_4Vm5xS3g';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const text = (body: string, status = 200) => new Response(body, { status, headers: {
  'access-control-allow-origin': '*', 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex',
} });

Deno.serve(async req => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return text('Solo GET.', 405);
  const k = new URL(req.url).searchParams.get('k') || '';
  if (!UUID.test(k)) return text('Este enlace no existe o fue apagado.', 404);
  try {
    const r = await fetch(RPC, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ k }), signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('rpc ' + r.status);
    const items = await r.json();
    return items ? text(listaTexto(items)) : text('Este enlace no existe o fue apagado.', 404);
  } catch (e) {
    console.error(e);
    return text('No se pudo leer la lista. Probá de nuevo en un rato.', 502);
  }
});
