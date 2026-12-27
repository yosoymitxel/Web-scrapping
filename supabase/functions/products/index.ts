// Buscador de productos: consulta varias tiendas en paralelo y cachea 6 h en public.products_cache.
import { withCap } from './shop-cap.mjs';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-expose-headers': '*' };
const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36';
const TTL = 6 * 3600 * 1000;
const SB = Deno.env.get('SUPABASE_URL')! + '/rest/v1/products_cache';
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const H = { apikey: KEY, authorization: 'Bearer ' + KEY, 'content-type': 'application/json' };

type P = { shop: string; name: string; price: number; old?: number; off?: number; img: string; url: string; via?: string };

const untag = (s: string) => { for (let p = ''; p !== s;) { p = s; s = s.replace(/<[^>]*>/g, ''); } return s; };
// &amp; va al final: así "&amp;#60;" queda como texto "&#60;" y no se decodifica dos veces.
const ent = (s: string) => untag(s).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const gs = (s: string) => Math.round(+s.replace(/[^\d]/g, '')) || 0;
const done = (shop: string, name: string, price: number, old: number, img: string, url: string): P | null => {
  if (!name || !price || !url) return null;
  const p: P = { shop, name, price, img, url };
  if (old > price) { p.old = old; p.off = Math.round((1 - price / old) * 100); }
  return p;
};
const html = async (url: string, ua = BROWSER) => {
  const r = await fetch(url, { headers: { 'user-agent': ua, 'accept-language': 'es-PY,es;q=0.9' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(String(r.status));
  return r.text();
};

// Contimarket envía una cabecera que el cliente de fetch rechaza: HTTP/1.0 a mano sobre TLS.
async function rawGet(host: string, path: string): Promise<string> {
  const ctl = AbortSignal.timeout(8000);
  const conn = await Deno.connectTls({ hostname: host, port: 443 });
  if (ctl.aborted) { conn.close(); throw new Error('raw: conexión tardía'); }
  ctl.addEventListener('abort', () => { try { conn.close(); } catch { /* ya cerrada */ } });
  await conn.write(new TextEncoder().encode(`GET ${path} HTTP/1.0\r\nHost: ${host}\r\nUser-Agent: ${BROWSER}\r\nAccept: text/html\r\nAccept-Encoding: identity\r\nConnection: close\r\n\r\n`));
  const chunks: Uint8Array[] = [];
  const buf = new Uint8Array(65536);
  try { for (let n = await conn.read(buf); n; n = await conn.read(buf)) chunks.push(buf.slice(0, n)); } catch { /* cierre sin close_notify */ }
  try { conn.close(); } catch { /* ya cerrada */ }
  const all = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  const txt = new TextDecoder().decode(all);
  const i = txt.indexOf('\r\n\r\n');
  if (!/^HTTP\/1\.[01] 200/.test(txt)) throw new Error('raw ' + txt.slice(0, 20));
  return txt.slice(i + 4);
}

function jsonObjectsAround(b: string, marker: string): unknown[] {
  const out: unknown[] = [];
  let from = 0;
  for (;;) {
    const i = b.indexOf(marker, from);
    if (i < 0) break;
    let d = 0, st = -1, ins = false;
    // el objeto del producto empieza en la llave que abre antes del marcador (a profundidad 0)
    for (let k = i; k >= 0; k--) { const c = b[k]; if (c === '}') d++; else if (c === '{') { if (!d) { st = k; break; } d--; } }
    if (st < 0) break;
    let dd = 0, en = -1;
    for (let k = st; k < b.length; k++) {
      const c = b[k];
      if (ins) { if (c === '\\') k++; else if (c === '"') ins = false; }
      else if (c === '"') ins = true;
      else if (c === '{') dd++;
      else if (c === '}') { dd--; if (!dd) { en = k; break; } }
    }
    if (en < 0) break;
    try { out.push(JSON.parse(b.slice(st, en + 1))); } catch { /* objeto incompleto */ }
    from = en + 1;
  }
  return out;
}

async function contimarket(q: string): Promise<P[]> {
  const path = '/search?Box=False&q=' + encodeURIComponent(q);
  const b = await html('https://www.contimarket.com' + path).catch(() => rawGet('www.contimarket.com', path));
  // deno-lint-ignore no-explicit-any
  return (jsonObjectsAround(b, '"ProductPrice"') as any[]).map(o => done('Contimarket', ent(o.Name || ''), Math.round(o.ProductPrice?.PriceValue || 0), Math.round(o.ProductPrice?.OldPriceValue || 0), o.DefaultPictureModel?.ImageUrl || '', o.Url || '')).filter(Boolean) as P[];
}

async function magento(shop: string, url: string, base = ''): Promise<P[]> {
  const b = await html(url);
  return b.split(/<li class="item product product-item/).slice(1).map(blk => {
    const link = blk.match(/class="product-item-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/) || blk.match(/href="([^"]+)"[^>]*class="product-item-link"[^>]*>([\s\S]*?)<\/a>/);
    const price = blk.match(/data-price-amount="([\d.]+)"[^>]*data-price-type="finalPrice"/);
    const old = blk.match(/data-price-amount="([\d.]+)"[^>]*data-price-type="oldPrice"/);
    const img = blk.match(/<img[^>]*src="(https?:[^"]+)"/);
    return link && price ? done(shop, ent(link[2]), gs(price[1].split('.')[0]), old ? gs(old[1].split('.')[0]) : 0, base + (img?.[1] || ''), link[1]) : null;
  }).filter(Boolean) as P[];
}
const naranja = (q: string) => magento('Tienda Naranja', 'https://tiendanaranja.com.py/catalogsearch/result/?q=' + encodeURIComponent(q));
const nissei = (q: string) => magento('Nissei', 'https://nissei.com/py/catalogsearch/result/?q=' + encodeURIComponent(q));


const pageLinks = (page: string, accept: (url: URL) => boolean, base: string): string[] => {
  const urls = new Set<string>();
  const host = new URL(base).hostname.replace(/^www\./, '');
  for (const match of page.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    try {
      const url = new URL(match[1].replace(/&amp;/g, '&'), base);
      if (url.protocol === 'https:' && url.hostname.replace(/^www\./, '') === host && accept(url)) urls.add(url.href);
    } catch { /* enlace inválido */ }
  }
  return [...urls];
};

function bristolProduct(page: string, fallbackUrl: string): P | null {
  const records = jsonObjectsAround(page, '"precioMonto"') as any[];
  for (const record of records) {
    const variant = record.variante || {};
    const name = record.nombre || record.nombreCompleto || variant.nombreCompleto || variant.nombre || record.producto?.nombre || '';
    const price = Number(record.precioMonto || 0);
    const old = Number(record.precioAnteriorMonto || record.precioListaMonto || 0);
    const rawImage = variant.img?.u || record.img || '';
    const image = rawImage.startsWith('//') ? 'https:' + rawImage : rawImage ? new URL(rawImage, 'https://www.bristol.com.py').href : '';
    const url = variant.url || fallbackUrl;
    const product = done('Bristol', ent(String(name)), price, old, image, url);
    if (product) return product;
  }
  return null;
}

async function bristol(q: string): Promise<P[]> {
  const origin = 'https://www.bristol.com.py';
  const searchUrl = origin + '/catalogo?q=' + encodeURIComponent(q);
  const page = await html(searchUrl);
  const fromListing = (jsonObjectsAround(page, '"precioMonto"') as any[])
    .map(record => bristolProduct(JSON.stringify(record), searchUrl))
    .filter(Boolean) as P[];
  if (fromListing.length) return [...new Map(fromListing.map(p => [p.url, p])).values()];

  const urls = pageLinks(page, url => url.pathname.startsWith('/catalogo/') && url.pathname.split('/').pop()!.includes('_'), origin).slice(0, 12);
  const details = await Promise.allSettled(urls.map(async url => bristolProduct(await html(url), url)));
  const products: P[] = [];
  for (const result of details) if (result.status === 'fulfilled' && result.value) products.push(result.value);
  return [...new Map(products.map(p => [p.url, p])).values()];
}


// Tupi responde 403 (desafío de Cloudflare) a IP de datacenter; queda por si lo levantan.
function tupiProducts(fragment: string): P[] {
  return fragment.split(/<div class="product_unit\b/).slice(1).map(block => {
    const url = block.match(/href=["'](https?:\/\/www\.tupi\.com\.py\/producto\/[^"']+)["']/i)?.[1]?.trim() || '';
    const title = block.match(/<a\b(?=[^>]*href=["'][^"']*\/producto\/)(?=[^>]*rel=["']tag["'])[^>]*>([\s\S]*?)<\/a>/i)?.[1] || '';
    const imagePath = block.match(/data-echo=["']([^"']+)["']/i)?.[1] ||
      block.match(/<img[^>]*class=["'][^"']*wp-post-image[^"']*["'][^>]*src=["']([^"']+)/i)?.[1] || '';
    const image = imagePath ? new URL(imagePath, 'https://www.tupi.com.py').href : '';
    const priceBlock = block.match(/<a\b[^>]*class=["'][^"']*add_to_cart_button_contado[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)?.[1] || '';
    const prices = [...ent(priceBlock).matchAll(/Gs\.?\s*([\d.]+)/gi)].map(match => gs(match[1]));
    const price = prices.at(-1) || 0;
    const old = prices.length > 1 ? prices[0] : 0;
    return done('Tupi', ent(title).replace(/\s+ver detalles\s*$/i, ''), price, old, image, url);
  }).filter(Boolean) as P[];
}

async function tupi(q: string): Promise<P[]> {
  const origin = 'https://www.tupi.com.py';
  const response = await fetch(origin + '/buscar_paginacion_p_group.php?query=' + encodeURIComponent(q), {
    headers: {
      'user-agent': BROWSER,
      'accept-language': 'es-PY,es;q=0.9',
      'accept': 'application/json, text/javascript, */*; q=0.01',
      'x-requested-with': 'XMLHttpRequest',
      'referer': origin + '/buscar?productos=' + encodeURIComponent(q),
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Tupi ' + response.status);
  const data = await response.json();
  const products = tupiProducts(typeof data.response === 'string' ? data.response : '');
  if (!products.length) throw new Error('Tupi pagination returned no product cards');
  return [...new Map(products.map(product => [product.url, product])).values()];
}

async function tecnoga(q: string): Promise<P[]> {
  const b = await html('https://tecnoga.com.py/?s=' + encodeURIComponent(q) + '&post_type=product', 'curl/8.5.0');
  return b.split('<div class="wd-product wd-col').slice(1).map(blk => {
    const link = blk.match(/<h3 class="wd-entities-title"><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/) || blk.match(/href="(https:\/\/tecnoga\.com\.py\/producto\/[^"]+)"[^>]*aria-label="([^"]+)"/);
    const img = blk.match(/<img[^>]*\ssrc="(https?:[^"]+)"/);
    const ins = blk.match(/<ins[^>]*>([\s\S]*?)<\/ins>/), del = blk.match(/<del[^>]*>([\s\S]*?)<\/del>/);
    const amounts = (s: string) => [...s.matchAll(/woocommerce-Price-amount[^>]*>[\s\S]*?<\/bdi>/g)].map(m => gs(ent(m[0])));
    const cur = amounts(ins ? ins[1] : blk)[0] || 0, old = del ? amounts(del[1])[0] || 0 : 0;
    return link ? done('Tecnoga', ent(link[2]), cur, old, img?.[1] || '', link[1]) : null;
  }).filter(Boolean) as P[];
}

// Cellshop: Adobe Live Search (los resultados se cargan por JS); precios en USD, se pasan a ₲ con la tasa de la tienda.
const CELL_RATE = 6200;
async function cellshop(q: string): Promise<P[]> {
  const query = `query($q:String!){productSearch(phrase:$q,page_size:40){items{productView{name url images{url} ...on SimpleProductView{price{final{amount{value currency}} regular{amount{value currency}}}} ...on ComplexProductView{priceRange{minimum{final{amount{value currency}} regular{amount{value currency}}}}}}}}}`;
  const r = await fetch('https://catalog-service.adobe.io/graphql', {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { 'content-type': 'application/json', 'x-api-key': 'search_gql', 'magento-environment-id': '21697142-5836-4c79-ae7e-765455f375aa', 'magento-website-code': 'base', 'magento-store-code': 'base', 'magento-store-view-code': 'default', 'magento-customer-group': 'b6589fc6ab0dc82cf12099d1c2d40ab994e8410c' },
    body: JSON.stringify({ query, variables: { q } }),
  });
  if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 120));
  const d = await r.json();
  if (d.errors) throw new Error(d.errors[0]?.message?.slice(0, 60));
  const gsOf = (a?: { value: number; currency: string }) => !a ? 0 : Math.round(a.currency === 'PYG' ? a.value : a.value * CELL_RATE);
  // deno-lint-ignore no-explicit-any
  return (d.data?.productSearch?.items || []).map((it: any) => {
    const v = it.productView || {}, pr = v.price || v.priceRange?.minimum || {};
    const img = v.images?.[0]?.url || '';
    return done('Cellshop', ent(v.name || ''), gsOf(pr.final?.amount), gsOf(pr.regular?.amount), img.startsWith('//') ? 'https:' + img : img, v.url || '');
  }).filter(Boolean) as P[];
}

// WooCommerce genérico: título del producto en un <a>, precio en woocommerce-Price-amount (<ins>/<del> si hay oferta)
const wooAmounts = (s: string) => [...s.matchAll(/woocommerce-Price-amount[^>]*>[\s\S]*?<\/bdi>/g)].map(m => gs(ent(m[0])));

async function pchouse(q: string): Promise<P[]> {
  const endpoint = 'https://www.pchouse.com.py/wp-json/wc/store/v1/products?search=' + encodeURIComponent(q) + '&per_page=100';
  const raw = await html(endpoint);
  const items = JSON.parse(raw);
  if (!Array.isArray(items)) throw new Error('PC House returned an invalid product list');
  const products = items.map(item => {
    const prices = item.prices || {};
    const image = item.images?.[0]?.src || item.images?.[0]?.thumbnail || '';
    return done(
      'PC House',
      ent(String(item.name || '')),
      gs(String(prices.price || '')),
      gs(String(prices.regular_price || '')),
      String(image),
      String(item.permalink || '')
    );
  }).filter(Boolean) as P[];
  return [...new Map(products.map(product => [product.url, product])).values()];
}


// Konext: catálogo WooCommerce Store API; precios publicados en guaraníes (minor unit del API).
async function konext(q: string): Promise<P[]> {
  const endpoint = 'https://konext.com.py/wp-json/wc/store/v1/products?search=' + encodeURIComponent(q) + '&per_page=100';
  const raw = await html(endpoint);
  const items = JSON.parse(raw);
  if (!Array.isArray(items)) throw new Error('Konext returned an invalid product list');
  const products = items.map(item => {
    const prices = item.prices || {};
    if (prices.currency_code && prices.currency_code !== 'PYG') return null;
    const minorUnit = Math.max(0, Math.min(4, Number(prices.currency_minor_unit) || 0));
    const divisor = 10 ** minorUnit;
    const amount = (value: unknown) => Math.round((Number(value) || 0) / divisor);
    const image = item.images?.[0]?.src || item.images?.[0]?.thumbnail || '';
    return done('Konext', ent(String(item.name || '')), amount(prices.price), amount(prices.regular_price), String(image), String(item.permalink || ''));
  }).filter(Boolean) as P[];
  return [...new Map(products.filter(product => product.url).map(product => [product.url, product])).values()];
}

// Shopping China: resultados renderizados en HTML por Rails; páginas de 24 productos.
function shoppingChinaPageProducts(page: string): P[] {
  const starts = [...page.matchAll(/<div\b(?=[^>]*class=["'][^"']*\bsc-prod-card-shell\b[^"']*["'])[^>]*>/gi)];
  return starts.map((match, index) => {
    const start = match.index ?? 0;
    const end = starts[index + 1]?.index ?? page.length;
    const card = page.slice(start, end);
    const link = card.match(/<a\b(?=[^>]*class=["'][^"']*\bsc-prod-card-link\b[^"']*["'])[^>]*href=["']([^"']+)["']/i);
    const name = card.match(/<span\b[^>]*class=["'][^"']*\bprod-title\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const price = card.match(/<span\b[^>]*class=["'][^"']*\blightning-prod-sale\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const image = card.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
    if (!link || !name || !price) return null;

    let productUrl = '', imageUrl = '';
    try { productUrl = new URL(link[1].replace(/&amp;/g, '&'), 'https://www.shoppingchina.com.py').href; } catch { return null; }
    try { imageUrl = image?.[1] ? new URL(image[1].replace(/&amp;/g, '&'), 'https://www.shoppingchina.com.py').href : ''; } catch { imageUrl = ''; }

    return done('Shopping China', ent(name[1]), gs(ent(price[1])), 0, imageUrl, productUrl);
  }).filter(Boolean) as P[];
}

async function shoppingChina(q: string): Promise<P[]> {
  const origin = 'https://www.shoppingchina.com.py';
  const searchUrl = origin + '/site/search?query=' + encodeURIComponent(q);
  const firstPage = await html(searchUrl);
  const firstProducts = shoppingChinaPageProducts(firstPage);
  if (!firstProducts.length) throw new Error('Shopping China returned no parseable products');

  const totalMatch = firstPage.match(/Mostrando productos[\s\S]*?<b[^>]*>\s*[\d.]+\s*-\s*[\d.]+\s*<\/b>\s*de\s*<b[^>]*>\s*([\d.]+)\s*<\/b>/i);
  const totalProducts = totalMatch ? gs(totalMatch[1]) : 0;
  const pageLinksFound = pageLinks(firstPage, url => url.pathname === '/site/search' && url.searchParams.get('query')?.toLowerCase() === q.toLowerCase(), origin);
  const linkedPages = pageLinksFound.map(link => Number(new URL(link).searchParams.get('page') || 1)).filter(Number.isFinite);
  const pageCountFromLinks = linkedPages.length ? Math.max(...linkedPages) : 1;
  const pageSize = firstProducts.length || 24;
  const pageCountFromTotal = totalProducts ? Math.ceil(totalProducts / pageSize) : 1;
  // Límite defensivo: las búsquedas normales tienen pocas páginas; evita consultas descontroladas.
  const pageCount = Math.min(8, Math.max(1, pageCountFromLinks, pageCountFromTotal));

  const products = [...firstProducts];
  const urls = Array.from({ length: pageCount - 1 }, (_, index) =>
    origin + '/site/search?page=' + (index + 2) + '&query=' + encodeURIComponent(q)
  );

  // Máximo tres páginas en paralelo para no golpear innecesariamente el catálogo.
  for (let offset = 0; offset < urls.length; offset += 3) {
    const batch = urls.slice(offset, offset + 3);
    const results = await Promise.allSettled(batch.map(url => html(url)));
    for (const result of results) {
      if (result.status === 'fulfilled') products.push(...shoppingChinaPageProducts(result.value));
    }
  }

  const unique = [...new Map(products.filter(p => p.url).map(p => [p.url, p])).values()];
  if (!unique.length) throw new Error('Shopping China returned no products');
  return unique;
}



// González Giménez: endpoint JSON público que el propio buscador usa para autocompletar.
async function gonzalezGimenez(q: string): Promise<P[]> {
  const origin = 'https://www.gonzalezgimenez.com.py';
  const url = origin + '/autocomplete?q=' + encodeURIComponent(q) + '&limit=100';
  const response = await fetch(url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36',
      'accept': 'application/json, text/plain, */*',
      'accept-language': 'es-PY,es;q=0.9',
      'referer': origin + '/buscador?q=' + encodeURIComponent(q) + '&buscar=',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('González Giménez HTTP ' + response.status);
  const data = await response.json();
  if (!Array.isArray(data?.data)) throw new Error('González Giménez returned an invalid autocomplete response');

  // El endpoint también encuentra subcadenas (por ejemplo, "TVT" en juegos de ollas).
  // En búsquedas cortas, exige coincidencia como palabra completa.
  const shortTerms = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(term => term.length === 2);
  const matchesWholeTerm = (value: string, term: string) =>
    new RegExp('(^|[^a-z0-9])' + term + '([^a-z0-9]|$)', 'i').test(value);
  const items = data.data.filter((item: any) => {
    const searchable = [item.nombre, item.categoria, item.marca].filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return shortTerms.every(term => matchesWholeTerm(searchable, term));
  });
  const products = items.map((item: any) => {
    const price = Number(item.precio || 0);
    const name = ent(String(item.nombre || ''));
    const image = String(item.imagen || '');
    const productUrl = item.url ? new URL(String(item.url), origin).href : '';
    return done('González Giménez', name, price, 0, image, productUrl);
  }).filter(Boolean) as P[];
  if (!products.length) throw new Error('González Giménez returned no matching products');
  return [...new Map(products.map(product => [product.url, product])).values()];
}

// Unicentro: API pública de VTEX Intelligent Search; 24 productos por página.
async function unicentroPage(q: string, from: number): Promise<P[]> {
  const url = 'https://pyunicentroprod.vtexcommercestable.com.br/api/io/_v/api/intelligent-search/product_search?query=' +
    encodeURIComponent(q) + '&map=ft&from=' + from + '&to=' + (from + 23);
  const response = await fetch(url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36',
      'accept': 'application/json, text/plain, */*',
      'accept-language': 'es-PY,es;q=0.9',
      'origin': 'https://www.unicentro.com.py',
      'referer': 'https://www.unicentro.com.py/search/?query=' + encodeURIComponent(q),
      'cache-control': 'no-cache',
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Unicentro HTTP ' + response.status);
  const data = await response.json();
  const items = Array.isArray(data) ? data : data?.products;
  if (!Array.isArray(items)) throw new Error('Unicentro returned an invalid catalog response');
  const mapped = items.map((item: any) => {
    const variants = Array.isArray(item.items) ? item.items : [];
    const offers = variants.flatMap((variant: any) => (variant.sellers || []).map((seller: any) => ({ variant, seller })));
    const priced = offers.filter(({ seller }: any) => Number(seller.commertialOffer?.Price) > 0);
    const selected = priced.find(({ seller }: any) => seller.sellerDefault) || priced[0];
    const offer = selected?.seller?.commertialOffer || {};
    const image = selected?.variant?.images?.[0]?.imageUrl || variants.find((variant: any) => variant.images?.[0]?.imageUrl)?.images?.[0]?.imageUrl || '';
    const productUrl = item.link ? new URL(item.link, 'https://www.unicentro.com.py').href : '';
    const price = Number(offer.Price || item.priceRange?.sellingPrice?.lowPrice || 0);
    const old = Number(offer.ListPrice || item.priceRange?.listPrice?.lowPrice || 0);
    return done('Unicentro', ent(String(item.productName || '')), price, old, String(image), productUrl);
  }).filter(Boolean) as P[];
  return mapped;
}

async function unicentro(q: string): Promise<P[]> {
  const first = await unicentroPage(q, 0);
  const products = [...first];
  // Máximo tres páginas simultáneas y ocho páginas totales (solo si la primera vino llena).
  for (let page = 1; first.length >= 24 && page < 8; page += 3) {
    const pages = Array.from({ length: Math.min(3, 8 - page) }, (_, index) => page + index);
    const results = await Promise.allSettled(pages.map(number => unicentroPage(q, number * 24)));
    let stop = false;
    for (let index = 0; index < results.length; index++) {
      const result = results[index];
      if (result.status === 'rejected') {
        if (pages[index] === 1) throw result.reason;
        stop = true;
        continue;
      }
      products.push(...result.value);
      if (result.value.length < 24) stop = true;
    }
    if (stop) break;
  }
  const unique = [...new Map(products.filter(product => product.url).map(product => [product.url, product])).values()];
  // VTEX busca por cualquier palabra ("pc" trae una maleta "Nexus Pc").
  return withEveryWord(q, unique);
}

// Para buscadores que también miran la descripción o buscan cualquier palabra: se exigen todas las palabras
// al inicio de alguna palabra del nombre. Las largas se recortan 2 letras para aceptar plurales (televisores/televisor).
function withEveryWord(q: string, products: P[]): P[] {
  const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = norm(q).split(/[^a-z0-9]+/).filter(word => word.length > 1).map(word => word.length > 5 ? word.slice(0, -2) : word);
  return products.filter(product => { const name = ' ' + norm(product.name).replace(/[^a-z0-9]+/g, ' ') + ' '; return words.every(word => name.includes(' ' + word)); });
}

// Universo: buscador en HTML (Laravel). También busca en la descripción ("cargador" trae celulares), por eso se filtra por nombre.
async function universo(q: string): Promise<P[]> {
  const b = await html('https://universo.com.py/buscar?q=' + encodeURIComponent(q));
  const products = b.split('product-card-variant-root').slice(1).map(blk => {
    const link = blk.match(/<a href="([^"]+)" class="[^"]*product-card-link/);
    const name = blk.match(/product-card-title-text">([^<]+)</);
    const img = blk.match(/<img src="([^"]+)" class="[^"]*product-card-image/);
    const price = blk.match(/product-card-cash-price">([^<]+)</), old = blk.match(/product-card-cash-prev-price">([^<]+)</);
    return link && name && price ? done('Universo', ent(name[1]), gs(price[1]), old ? gs(old[1]) : 0, img?.[1] || '', link[1]) : null;
  }).filter(Boolean) as P[];
  return withEveryWord(q, [...new Map(products.map(product => [product.url, product])).values()]);
}

async function wilmar(q: string): Promise<P[]> {
  const b = await html('https://wilmarcenter.com.py/?s=' + encodeURIComponent(q) + '&post_type=product');
  return b.split('<div class="etheme-product-grid-image">').slice(1).map(blk => {
    const link = blk.match(/etheme-product-grid-title"><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    const img = blk.match(/<img[^>]*\ssrc="(https?:[^"]+)"/);
    const ins = blk.match(/<ins[^>]*>([\s\S]*?)<\/ins>/), del = blk.match(/<del[^>]*>([\s\S]*?)<\/del>/);
    return link ? done('Wilmar', ent(link[2]), wooAmounts(ins ? ins[1] : blk)[0] || 0, del ? wooAmounts(del[1])[0] || 0 : 0, img?.[1] || '', link[1]) : null;
  }).filter(Boolean) as P[];
}

async function mega(q: string): Promise<P[]> {
  const b = await html('https://megaelectronicos.com.py/producto/buscar/?search=' + encodeURIComponent(q), 'curl/8.5.0');
  return b.split(/<a href="(?=https:\/\/megaelectronicos\.com\.py\/producto\/\d)/).slice(1).map(blk => {
    if (!/^[^"]+" class="p-card/.test(blk)) return null;
    const url = blk.slice(0, blk.indexOf('"'));
    const name = blk.match(/class="p-title[^"]*"[^>]*>([\s\S]*?)<\/h3>/);
    const img = blk.match(/<img[^>]*\ssrc="(https?:[^"]+)"/);
    const prices = [...blk.split('</a>')[0].matchAll(/Gs\.\s*([\d.]+)/g)].map(m => gs(m[1]));
    const cur = Math.min(...prices), old = Math.max(...prices);
    return name && prices.length ? done('Mega', ent(name[1]), cur, old, img?.[1] || '', url) : null;
  }).filter(Boolean) as P[];
}

async function hogar(q: string): Promise<P[]> {
  const O = 'https://www.hogarfeliz.com.py/';
  const b = await html(O + 'productos?q=' + encodeURIComponent(q) + '&orderby=price');
  return b.split('<div class="product">').slice(1).map(blk => {
    const link = blk.match(/<a title="[^"]*" href="([^"]+)"/);
    const name = blk.match(/woocommerce-loop-product__title">([\s\S]*?)<\/h2>/);
    const img = blk.match(/data-src="([^"]+)"/);
    const price = blk.match(/<span class="price">([\s\S]*?)<\/span>\s*<!--/)?.[1] || '';
    const ins = gs(ent(price.match(/<ins>([\s\S]*?)<\/ins>/)?.[1] || ''));
    const rest = [...price.replace(/<ins>[\s\S]*?<\/ins>/, '').matchAll(/class="amount">([^<]+)</g)].map(m => gs(m[1]));
    const cur = ins || rest[0] || 0, old = ins ? rest[0] || 0 : 0;
    return link && name ? done('Hogar Feliz', ent(name[1]), cur, old, img ? (img[1].startsWith('http') ? img[1] : O + img[1]) : '', link[1].startsWith('http') ? link[1] : O + link[1]) : null;
  }).filter(Boolean) as P[];
}

async function porter(q: string): Promise<P[]> {
  const b = await html('https://porter.com.py/index.php?route=product/search&search=' + encodeURIComponent(q), 'curl/8.5.0');
  return b.split('<div class="product-thumb">').slice(1).map(blk => {
    const link = blk.match(/<div class="name"><a href="([^"]+)">([\s\S]*?)<\/a>/);
    const img = blk.match(/<img[^>]*\s(?:data-src|src)="(https?:[^"]+)"/);
    const cur = blk.match(/class="price-(?:new|normal)">([^<]+)</), old = blk.match(/class="price-old">([^<]+)</);
    return link && cur ? done('Porter', ent(link[2]), gs(cur[1]), old ? gs(old[1]) : 0, img?.[1] || '', link[1].replace(/[?&]search=[^&]*/, '')) : null;
  }).filter(Boolean) as P[];
}


// PrestaShop (Visuar, Innovagame): el propio buscador devuelve JSON con ajax=1.
async function prestashop(shop: string, url: string): Promise<P[]> {
  const r = await fetch(url, { headers: { 'user-agent': BROWSER, 'accept': 'application/json', 'x-requested-with': 'XMLHttpRequest', 'accept-language': 'es-PY,es;q=0.9' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(shop + ' HTTP ' + r.status);
  const d = await r.json();
  if (!Array.isArray(d?.products)) throw new Error(shop + ' returned no product list');
  // deno-lint-ignore no-explicit-any
  return d.products.map((x: any) => done(shop, ent(String(x.name || '')), Math.round(Number(x.price_amount) || gs(String(x.price || ''))), Math.round(Number(x.regular_price_amount) || 0), String(x.cover?.bySize?.home_default?.url || x.cover?.large?.url || ''), String(x.url || x.link || ''))).filter(Boolean) as P[];
}
const visuar = (q: string) => prestashop('Visuar', 'https://visuar.com.py/module/iqitsearch/searchiqit?s=' + encodeURIComponent(q) + '&ajax=1');
const innovagame = (q: string) => prestashop('Innovagame', 'https://www.innovagame.com.py/index.php?controller=search&s=' + encodeURIComponent(q) + '&ajax=1');

// Avanza: la tienda carga su catálogo completo (USD) desde /api/shop-catalogo; se guarda 30 min en memoria
// y se filtra acá. El precio de contado (precio_minorista) se pasa a ₲ con la cotización de la propia tienda.
// usd: precio en la moneda del producto (USD, o ₲ si pyg es true).
let avanzaCache: { at: number; items: { name: string; usd: number; pyg?: boolean; stock: number }[]; rate: number } | null = null;
async function avanza(q: string): Promise<P[]> {
  if (!avanzaCache || Date.now() - avanzaCache.at > 30 * 60e3) {
    const [cat, fx] = await Promise.all([
      fetch('https://avanzagroupshop.com/api/shop-catalogo', { headers: { 'user-agent': BROWSER }, signal: AbortSignal.timeout(15000) }).then(r => r.json()),
      fetch('https://avanzagroupshop.com/api/cotizaciones/listar', { headers: { 'user-agent': BROWSER }, signal: AbortSignal.timeout(8000) }).then(r => r.json()).catch(() => []),
    ]);
    // deno-lint-ignore no-explicit-any
    const rate = Number((Array.isArray(fx) ? fx : []).find((c: any) => c.descripcion === 'USD')?.venta) || 0;
    if (!rate) throw new Error('Avanza: sin cotización USD');
    const byId = new Map<number, { name: string; usd: number; pyg?: boolean; stock: number }>();
    // deno-lint-ignore no-explicit-any
    for (const x of (cat?.products || []) as any[]) {
      const usd = Number(x.precio_minorista) || Number(x.precio_venta) || 0;
      const stock = Number(x.stock) || 0;
      if (!usd || (x.moneda_txt !== 'USD' && x.moneda_txt !== 'PYG')) continue;
      const prev = byId.get(x.id_mercaderia);
      byId.set(x.id_mercaderia, { name: String(x.nombre || ''), usd, pyg: x.moneda_txt === 'PYG', stock: (prev?.stock || 0) + stock });
    }
    avanzaCache = { at: Date.now(), items: [...byId.values()].filter(x => x.stock > 0 && x.name), rate };
  }
  const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = norm(q).split(/[^a-z0-9]+/).filter(w => w.length > 1);
  if (!words.length) return [];
  const { items, rate } = avanzaCache;
  return items.filter(x => { const n = ' ' + norm(x.name).replace(/[^a-z0-9]+/g, ' ') + ' '; return words.every(w => n.includes(' ' + w)); }).slice(0, 60)
    .map(x => done('Avanza', ent(x.name), x.pyg ? Math.round(x.usd) : Math.round(x.usd * rate / 100) * 100, 0, '', 'https://avanzagroupshop.com/?q=' + encodeURIComponent(x.name))).filter(Boolean) as P[];
}

// Rebuscate: comparador con tiendas que no leemos directo (Mercado Digital, Sara Comercial, Central Shop,
// supermercados…). Su página de resultados trae los productos en el payload de Next.js. Solo se suman las
// tiendas que no están ya en este buscador; el enlace va a la ficha de Rebuscate, que tiene el link a la tienda.
const rscText = (page: string) => [...page.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map(m => { try { return JSON.parse(m[1]); } catch { return ''; } }).join('');
function jsonArrayAfter(text: string, marker: string): unknown[] {
  const i = text.indexOf(marker); if (i < 0) return [];
  const st = text.indexOf('[', i); let d = 0, ins = false;
  for (let k = st; k < text.length; k++) {
    const c = text[k];
    if (ins) { if (c === '\\') k++; else if (c === '"') ins = false; }
    else if (c === '"') ins = true;
    else if (c === '[') d++;
    else if (c === ']') { d--; if (!d) { try { return JSON.parse(text.slice(st, k + 1)); } catch { return []; } } }
  }
  return [];
}
const shopKey = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
async function rebuscate(q: string): Promise<P[]> {
  const page = await html('https://rebuscate.com/results?q=' + encodeURIComponent(q));
  // deno-lint-ignore no-explicit-any
  const products = jsonArrayAfter(rscText(page), '"initialProducts":') as any[];
  if (!products.length) throw new Error('Rebuscate: sin productos en la página');
  const out: P[] = [];
  for (const product of products) {
    const url = 'https://rebuscate.com/product/' + encodeURIComponent(String(product.globalSku || ''));
    for (const offer of (product.prices || [])) {
      if (!offer.inStock) continue;
      const price = Math.round(Number(offer.isOnOffer && offer.offerPrice ? offer.offerPrice : offer.latestPrice) || 0);
      const old = offer.isOnOffer && offer.offerPrice ? Math.round(Number(offer.latestPrice) || 0) : 0;
      const p = done(String(offer.storeName), ent(String(offer.productName || product.name || '')), price, old, String(offer.productImage || product.imageUrl || ''), url);
      if (p) out.push({ ...p, via: 'Rebuscate' });
    }
  }
  return [...new Map(out.map(p => [p.shop + '|' + p.name, p])).values()];
}

// MicrOfertas: búsqueda HTML de /buscar-avanzado.php. La ficha pública usa tarjetas .product-card.
async function microOfertas(q: string): Promise<P[]> {
  const origin = 'https://www.micro.com.py';
  const searchUrl = origin + '/buscar-avanzado.php?q=' + encodeURIComponent(q) +
    '&cat=&brand=&price_min=&price_max=&sort=newest';
  const response = await fetch(searchUrl, {
    headers: {
      'user-agent': BROWSER,
      'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'accept-language': 'es-PY,es;q=0.9',
      'referer': origin + '/buscar-avanzado.php',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('MicrOfertas HTTP ' + response.status);
  const page = await response.text();
  const lower = page.toLowerCase();
  if (lower.includes('checking your browser') || lower.includes('verify you are human')) {
    throw new Error('MicrOfertas devolvió un desafío anti-bot');
  }
  const reported = page.match(/([0-9][0-9.]*)\s+producto\(s\)\s+encontrado\(s\)/i);
  const reportedCount = reported ? gs(reported[1]) : null;
  const cards = page.split(/<div\s+class=["']product-card["'][^>]*>/i).slice(1);
  const products = cards.map(block => {
    const title = block.match(/<h3\b[^>]*class=["'][^"']*\bproduct-name\b[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i)?.[1] || '';
    const productPath = block.match(/<a\b[^>]*href=["']([^"']*\/producto\/[^"']+)["']/i)?.[1] || '';
    const imageTag = block.match(/<img\b[^>]*>/i)?.[0] || '';
    const imagePath = imageTag.match(/\bsrc=["']([^"']+)["']/i)?.[1] ||
      imageTag.match(/\bdata-src=["']([^"']+)["']/i)?.[1] || '';
    const priceBlock = block.match(/<div\b[^>]*class=["'][^"']*\bproduct-price\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
    const oldBlock = block.match(/<(?:div|span)\b[^>]*class=["'][^"']*(?:product-price-old|price-old|old-price)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span)>/i)?.[1] || '';
    const name = ent(title);
    const price = gs(ent(priceBlock));
    const old = gs(ent(oldBlock));
    let productUrl = '', imageUrl = '';
    try {
      productUrl = productPath ? new URL(productPath.replace(/&amp;/g, '&'), origin).href : '';
      if (productUrl) {
        const parsed = new URL(productUrl);
        parsed.searchParams.set('ref', 'D67ZZWYQ');
        productUrl = parsed.href;
      }
    } catch { productUrl = ''; }
    try { imageUrl = imagePath ? new URL(imagePath.replace(/&amp;/g, '&'), origin).href : ''; } catch { imageUrl = ''; }
    return done('MicrOfertas', name, price, old, imageUrl, productUrl);
  }).filter(Boolean) as P[];
  if (reportedCount !== null && reportedCount > 0 && !products.length) {
    throw new Error('MicrOfertas: no se pudieron interpretar las tarjetas del catálogo');
  }
  return [...new Map(products.filter(p => p.url).map(p => [p.url, p])).values()];
}

const SHOPS: [string, (q: string) => Promise<P[]>][] = [['Contimarket', contimarket], ['Tienda Naranja', naranja], ['Tecnoga', tecnoga], ['PC House', pchouse], ['Konext', konext], ['Nissei', nissei], ['Cellshop', cellshop], ['Wilmar', wilmar], ['Mega', mega], ['Hogar Feliz', hogar], ['Porter', porter], ['Tupi', tupi], ['Bristol', bristol], ['Shopping China', shoppingChina], ['Unicentro', unicentro], ['Universo', universo], ['González Giménez', gonzalezGimenez], ['Visuar', visuar], ['Innovagame', innovagame], ['Avanza', avanza], ['MicrOfertas', microOfertas]];
// Rebuscate va aparte: suma tiendas extra y no se cuenta como una tienda propia.
const ALL: [string, (q: string) => Promise<P[]>][] = [...SHOPS, ['Rebuscate', rebuscate]];

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const fmt = (n: number) => '₲ ' + n.toLocaleString('es-PY');
const table = (q: string, d: P[]) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Precios de ${esc(q)} en Paraguay</title></head><body><h1>Precios de «${esc(q)}» en tiendas de Paraguay</h1><p>${d.length} resultados, de menor a mayor precio, en guaraníes.</p>${d.length ? `<table><thead><tr><th>Producto</th><th>Tienda</th><th>Precio</th><th>Antes</th><th>Descuento</th><th>Enlace</th></tr></thead><tbody>${d.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.shop)}</td><td>${fmt(p.price)}</td><td>${p.old ? fmt(p.old) : ''}</td><td>${p.off ? p.off + '%' : ''}</td><td><a href="${esc(p.url)}">${esc(p.url)}</a></td></tr>`).join('')}</tbody></table>` : '<p>Ninguna tienda tiene este producto.</p>'}</body></html>`;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 80);
  const json = (d: unknown, extra: Record<string, string> = {}) => new Response(JSON.stringify(d), { headers: { ...CORS, 'content-type': 'application/json', ...extra } });
  if (!q) return json([]);
  const cacheKey = 'v10:' + q.replace(/\s+/g, ' ');
  // ?debug=1: sin caché, devuelve cuántos trajo cada tienda y los errores
  if (url.searchParams.has('debug')) {
    const res = await Promise.allSettled(ALL.map(([name, f]) => withCap(name, () => f(q))));
    return json(Object.fromEntries(res.map((r, i) => [ALL[i][0], r.status === 'fulfilled' ? { n: r.value.length, first: r.value[0] } : { error: String(r.reason?.message) }])));
  }
  // &format=html: tabla HTML simple para lectores que no aceptan JSON
  const out = url.searchParams.get('format') === 'html' ? (d: P[], extra: Record<string, string> = {}) => new Response(table(q, d), { headers: { ...CORS, 'content-type': 'text/html; charset=utf-8', ...extra } }) : json;
  const forceRefresh = url.searchParams.get('refresh') === '1';
  if (!forceRefresh) {
    try {
      const r = await fetch(`${SB}?key=eq.${encodeURIComponent(cacheKey)}&select=data,at`, { headers: H });
      const row = (await r.json())?.[0];
      if (row && Date.now() - new Date(row.at).getTime() < TTL) return out(row.data, { 'x-cache': 'hit' });
    } catch { /* sin caché */ }
  }
  const res = await Promise.allSettled(ALL.map(([name, f]) => withCap(name, () => f(q))));
  const errs: string[] = [];
  const all: P[] = [];
  res.forEach((r, i) => { if (r.status === 'fulfilled') all.push(...r.value); else errs.push(ALL[i][0] + ':' + r.reason?.message); });
  // Ofertas de Rebuscate: solo de tiendas que no respondieron acá (si Tupi o Naranja fallan, entran por Rebuscate).
  const answered = new Set(all.filter(p => !p.via).map(p => shopKey(p.shop)));
  for (let i = all.length - 1; i >= 0; i--) if (all[i].via === 'Rebuscate' && answered.has(shopKey(all[i].shop))) all.splice(i, 1);
  all.sort((a, b) => a.price - b.price);
  const counts = Object.fromEntries([...SHOPS.map(([n]) => [n, all.filter(p => p.shop === n).length]), ['Rebuscate', all.filter(p => p.via === 'Rebuscate').length]]);
  if (all.length) {
    await fetch(SB, { method: 'POST', headers: { ...H, prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ key: cacheKey, data: all, at: new Date().toISOString() }) }).catch(() => {});
  }
  return out(all, { 'x-cache': 'miss', 'x-counts': JSON.stringify(counts), 'x-errors': errs.join(' | ').slice(0, 300) });
});
