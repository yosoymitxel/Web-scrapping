// Producto por código de barras: precios en tiendas de Paraguay desde la ficha pública de Rebuscate
// (rebuscate.com/product/<código>, permitida por su robots.txt; trae schema.org Product con ofertas).
// Si Rebuscate no lo tiene, Open Food Facts da al menos el nombre. Solo lectura, sin datos del usuario.
// Desplegada con verify_jwt false: GET /functions/v1/barcode?code=7891000016565
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const cache = new Map<string, { at: number; body: unknown }>();
const TTL = 3 * 3600e3;
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36';

// EAN-13, EAN-8, UPC-A o UPC-E con dígito verificador válido (descarta lecturas falsas de la cámara).
const validCode = (code: string) => {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = code.split('').map(Number), check = digits.pop()!;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
};

const fromRebuscate = async (code: string) => {
  const url = 'https://rebuscate.com/product/' + code;
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-PY,es;q=0.9' }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) return null;
  const html = await r.text();
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let data: any;
    try { data = JSON.parse(m[1]); } catch { continue; }
    if (data?.['@type'] !== 'Product') continue;
    const list = Array.isArray(data.offers?.offers) ? data.offers.offers : [];
    const offers = list.map((o: any) => ({ shop: String(o.seller?.name || ''), price: Math.round(Number(o.price) || 0), url: String(o.url || '') }))
      .filter((o: any) => o.shop && o.price > 0).sort((a: any, b: any) => a.price - b.price);
    return {
      code, source: 'rebuscate', url,
      name: String(data.name || '').trim(),
      brand: String(data.brand?.name || ''),
      image: Array.isArray(data.image) ? String(data.image[0] || '') : String(data.image || ''),
      low: offers[0]?.price || 0, high: offers.at(-1)?.price || 0,
      offers,
      // Un solo local suele ser un código mal cargado por esa tienda: se avisa en la app.
      doubtful: offers.length === 1,
    };
  }
  return null;
};

const fromOpenFoodFacts = async (code: string) => {
  const r = await fetch('https://world.openfoodfacts.org/api/v2/product/' + code + '.json?fields=product_name,brands,quantity,image_front_small_url', { headers: { 'User-Agent': 'PanelCompraPY/1.0' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const d = await r.json();
  const p = d?.product;
  if (d?.status !== 1 || !p?.product_name) return null;
  const name = [p.product_name, p.quantity].filter(Boolean).join(' ').trim();
  return { code, source: 'openfoodfacts', url: 'https://world.openfoodfacts.org/product/' + code, name, brand: String(p.brands || '').split(',')[0].trim(), image: String(p.image_front_small_url || ''), low: 0, high: 0, offers: [], doubtful: false };
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const code = (new URL(req.url).searchParams.get('code') || '').replace(/\D/g, '');
  const json = (body: unknown, status = 200, maxAge = 0) => Response.json(body, { status, headers: { ...CORS, 'Cache-Control': maxAge ? 'public, max-age=' + maxAge : 'no-store' } });
  if (!validCode(code)) return json({ error: 'Código inválido', code }, 400);
  const hit = cache.get(code);
  if (hit && Date.now() - hit.at < TTL) return json(hit.body, 200, 3600);
  try {
    const product = await fromRebuscate(code).catch(() => null) || await fromOpenFoodFacts(code).catch(() => null);
    const body = product || { code, source: '', name: '', offers: [], notFound: true };
    cache.set(code, { at: Date.now(), body });
    return json(body, 200, product ? 3600 : 600);
  } catch (e) {
    return json({ error: String(e), code }, 502);
  }
});
