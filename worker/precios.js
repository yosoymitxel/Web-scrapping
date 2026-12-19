// Páginas de precios indexables (SEO/GEO) sobre la función de Supabase.
// /p/monitor-xiaomi → página HTML con tabla, JSON-LD y caché de 6 h. /?q=… redirige ahí.
// /sitemap.xml y /robots.txt salen de POPULAR.
const API = 'https://uxhftljmnljmtyynzyie.supabase.co/functions/v1/products';
const PANEL = 'https://yosoymitxel.github.io/Web-scrapping/';
const TTL = 6 * 3600;
const MAX_ROWS = 100; // páginas livianas: las búsquedas amplias traen 600+ resultados
const POPULAR = [
  'iphone', 'samsung galaxy', 'xiaomi', 'redmi note', 'motorola', 'monitor', 'monitor xiaomi', 'monitor samsung',
  'notebook', 'notebook lenovo', 'macbook', 'tablet', 'smart tv', 'tv 55', 'tv 65', 'playstation 5', 'nintendo switch',
  'auriculares bluetooth', 'xiaomi buds', 'airpods', 'smartwatch', 'parlante jbl', 'aire acondicionado', 'heladera',
  'lavarropas', 'microondas', 'freidora de aire', 'cafetera', 'aspiradora', 'ventilador', 'impresora', 'disco ssd',
  'mouse gamer', 'teclado mecanico', 'silla gamer', 'router', 'camara de seguridad', 'tarjeta de video', 'procesador ryzen',
];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const gs = n => 'Gs. ' + Math.round(n).toLocaleString('es-PY');
const slugOf = q => q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const nameOf = slug => slug.replace(/-/g, ' ');
const title = s => s.replace(/(^|\s)(\p{L})/gu, (_, a, c) => a + c.toUpperCase());
const day = () => new Date().toLocaleDateString('es-PY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Asuncion' });
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const json = o => JSON.stringify(o).replace(/</g, '\\u003c');

const CSS = `:root{color-scheme:dark light;--bg:#111318;--fg:#e9eaee;--mut:#9aa0ab;--line:#262a33;--acc:#6dd58c}
@media(prefers-color-scheme:light){:root{--bg:#fafaf8;--fg:#15171c;--mut:#5d6370;--line:#e2e3e6;--acc:#1f8a46}}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--fg)}
main{max-width:860px;margin:auto;padding:24px 16px 48px}a{color:var(--acc)}nav.bc{font-size:14px;color:var(--mut)}
h1{font-size:clamp(24px,5vw,34px);line-height:1.15;margin:12px 0 8px}h2{font-size:18px;margin:32px 0 12px}.sum{color:var(--mut);margin:0 0 20px}
.k{display:flex;gap:24px;flex-wrap:wrap;margin:0 0 24px}.k b{display:block;font-size:22px;font-variant-numeric:tabular-nums}.k span{font-size:13px;color:var(--mut)}
.t{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:15px}td,th{padding:10px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle}
th{font-size:13px;color:var(--mut);font-weight:500}td.n{white-space:nowrap;font-variant-numeric:tabular-nums}img{width:44px;height:44px;object-fit:contain;border-radius:6px;background:#fff}
s{color:var(--mut)}.rel{display:flex;flex-wrap:wrap;gap:8px;padding:0;list-style:none}.rel a{display:inline-block;padding:6px 12px;border:1px solid var(--line);border-radius:999px;text-decoration:none;color:var(--fg);font-size:14px}
form{display:flex;gap:8px;margin:24px 0}input{flex:1;min-width:0;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:transparent;color:inherit;font:inherit}button{padding:10px 16px;border:0;border-radius:10px;background:var(--acc);color:#0c0d10;font:inherit;font-weight:600}
footer{margin-top:40px;font-size:13px;color:var(--mut)}`;

const shell = ({ t, desc, canon, ld, body }) => `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t)}</title>
<meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(canon)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Panel PY"><meta property="og:title" content="${esc(t)}">
<meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canon)}"><meta name="twitter:card" content="summary">
${ld.map(o => `<script type="application/ld+json">${json(o)}</script>`).join('')}<style>${CSS}</style></head><body><main>${body}
<form action="/"><input name="q" placeholder="Buscar otro producto" aria-label="Producto"><button>Buscar</button></form>
<footer>Panel PY compara precios de tiendas de Paraguay. Datos para IA: <a href="${PANEL}llms.txt">llms.txt</a>.</footer></main></body></html>`;

const related = (origin, slug) => {
  const pool = POPULAR.map(slugOf).filter(s => s !== slug);
  const first = slug.split('-')[0];
  return [...new Set([...pool.filter(s => s.includes(first)), ...pool])].slice(0, 12)
    .map(s => `<li><a href="${origin}/p/${s}">${esc(title(nameOf(s)))}</a></li>`).join('');
};

function page(origin, slug, items) {
  const q = nameOf(slug), Q = title(q), canon = `${origin}/p/${slug}`, today = day();
  const list = items.filter(p => p && p.price > 0 && p.name).sort((a, b) => a.price - b.price);
  const shops = new Set(list.map(p => p.shop));
  const min = list[0]?.price, max = list.at(-1)?.price;
  const t = list.length ? `${Q} — Precio Paraguay desde ${gs(min)} | Panel PY` : `${Q} — Precios en Paraguay | Panel PY`;
  const desc = list.length
    ? `Compará ${list.length} precios de ${Q} en ${shops.size} tiendas de Paraguay: desde ${gs(min)} hasta ${gs(max)}. Actualizado el ${today}.`
    : `Precios de ${Q} en tiendas de Paraguay. Actualizado el ${today}.`;
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Panel PY', item: PANEL },
    { '@type': 'ListItem', position: 2, name: 'Precios', item: `${origin}/` },
    { '@type': 'ListItem', position: 3, name: Q, item: canon }] };
  const itemList = { '@context': 'https://schema.org', '@type': 'ItemList', name: `Precios de ${Q} en Paraguay`, numberOfItems: list.length,
    itemListElement: list.slice(0, 20).map((p, i) => ({ '@type': 'ListItem', position: i + 1, item: {
      '@type': 'Product', name: p.name, ...(safeUrl(p.img) && { image: p.img }),
      offers: { '@type': 'Offer', price: p.price, priceCurrency: 'PYG', url: safeUrl(p.url) || canon, seller: { '@type': 'Organization', name: p.shop } } } })) };
  const rows = list.slice(0, MAX_ROWS).map(p => `<tr><td>${safeUrl(p.img) ? `<img src="${esc(p.img)}" alt="" loading="lazy" decoding="async">` : ''}</td><td>${esc(p.name)}</td><td>${esc(p.shop)}</td>
<td class="n"><b>${gs(p.price)}</b>${p.old > p.price ? `<br><s>${gs(p.old)}</s>${p.off ? ` −${p.off}%` : ''}` : ''}</td><td>${safeUrl(p.url) ? `<a href="${esc(p.url)}" rel="nofollow noopener">Ver</a>` : ''}</td></tr>`).join('');
  const body = `<nav class="bc" aria-label="Ruta"><a href="${PANEL}">Panel PY</a> › <a href="${origin}/">Precios</a> › ${esc(Q)}</nav>
<h1>${esc(Q)}: precios en Paraguay</h1>
<p class="sum">${list.length ? `El más barato es <b>${esc(list[0].name)}</b> en ${esc(list[0].shop)} a ${gs(min)}. ${list.length} resultados en ${shops.size} tiendas, de menor a mayor precio.${list.length > MAX_ROWS ? ` Se muestran los ${MAX_ROWS} más baratos.` : ''}` : 'Ninguna tienda tiene este producto ahora.'} Actualizado el ${today}.</p>
${list.length ? `<div class="k"><div><b>${gs(min)}</b><span>Precio más bajo</span></div><div><b>${gs(max)}</b><span>Precio más alto</span></div><div><b>${shops.size}</b><span>Tiendas</span></div></div>
<div class="t"><table><thead><tr><th><span hidden>Foto</span></th><th>Producto</th><th>Tienda</th><th>Precio</th><th><span hidden>Enlace</span></th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
<p><a href="${PANEL}?q=${encodeURIComponent(q)}#compras">Seguir este precio en Panel PY</a></p>
<h2>Otras búsquedas</h2><ul class="rel">${related(origin, slug)}</ul>`;
  return shell({ t, desc, canon, ld: list.length ? [crumbs, itemList] : [crumbs], body });
}

const home = origin => shell({
  t: 'Precios de productos en Paraguay | Panel PY', canon: `${origin}/`,
  desc: 'Compará precios de tecnología y electrodomésticos en más de 20 tiendas de Paraguay, en guaraníes y de menor a mayor.',
  ld: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Panel PY', url: `${origin}/`,
    potentialAction: { '@type': 'SearchAction', target: `${origin}/?q={q}`, 'query-input': 'required name=q' } }],
  body: `<h1>Precios de productos en Paraguay</h1><p class="sum">Más de 20 tiendas, en guaraníes y de menor a mayor precio.</p>
<h2>Más buscados</h2><ul class="rel">${POPULAR.map(q => `<li><a href="${origin}/p/${slugOf(q)}">${esc(title(q))}</a></li>`).join('')}</ul>`,
});

const sitemap = origin => {
  const d = new Date().toISOString().slice(0, 10);
  const urls = [`${origin}/`, ...POPULAR.map(q => `${origin}/p/${slugOf(q)}`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${u}</loc><lastmod>${d}</lastmod><changefreq>daily</changefreq></url>`).join('\n')}\n</urlset>`;
};

const robots = origin => `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;

async function render(url) {
  const origin = url.origin, path = url.pathname.replace(/\/+$/, '') || '/';
  const html = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': `public, max-age=${TTL}` } });
  const text = (body, type) => new Response(body, { headers: { 'content-type': type + '; charset=utf-8', 'cache-control': 'public, max-age=86400' } });
  if (path === '/google8acfebc7f9abc4a9.html') return text('google-site-verification: google8acfebc7f9abc4a9.html', 'text/html');
  if (path === '/robots.txt') return text(robots(origin), 'text/plain');
  if (path === '/sitemap.xml') return text(sitemap(origin), 'application/xml');
  const q = url.searchParams.get('q');
  if (path === '/' && q) {
    const s = slugOf(q);
    return s ? Response.redirect(`${origin}/p/${s}`, 301) : html(home(origin));
  }
  if (path === '/') return html(home(origin));
  const m = path.match(/^\/p\/([a-z0-9-]{1,80})$/);
  if (!m) return html(home(origin), 404);
  const r = await fetch(`${API}?q=${encodeURIComponent(nameOf(m[1]))}`);
  if (!r.ok) return new Response('Las tiendas no respondieron. Probá de nuevo en un rato.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  const items = await r.json().catch(() => []);
  return html(page(origin, m[1], Array.isArray(items) ? items : []));
}

export default {
  async fetch(req, env, ctx) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405 });
    const url = new URL(req.url);
    const cache = globalThis.caches?.default;
    const key = new Request(url.toString());
    let res = cache && await cache.match(key);
    if (!res) {
      res = await render(url);
      if (cache && res.status === 200) ctx?.waitUntil?.(cache.put(key, res.clone()));
    }
    res = new Response(req.method === 'HEAD' ? null : res.body, res);
    res.headers.set('access-control-allow-origin', '*');
    return res;
  },
};
