import { findWishlistMatch, isSameProductModel } from './supabase/functions/notify/product-matching.mjs?v=20261120-4';
import { analyzeWishlistPrice, findComparableOffers } from './supabase/functions/notify/wishlist-tracking.mjs?v=20261126-1';
import { categoryOfProduct, filterProducts, parseTerms, matchesTerms, strictTerms, relevance } from './scripts/product-filters.mjs?v=20261130-1';
import { normalizePromoSearchText, searchPromos } from './scripts/promo-search.mjs?v=20261127-1';
import { gameStoreLinks } from './scripts/game-store-links.mjs?v=20261228-2';
import { gameHash, parseGameHash } from './scripts/game-links.mjs?v=20261228-2';
import { filterGames, gamePrice, isGameLow } from './scripts/game-filters.mjs?v=20261228-2';
import { updateFollowedStore, isFollowExpired, cardDealsForShop, isMyBank, myBanksFirst } from './supabase/functions/notify/store-follow.mjs?v=20261222-2';
import { listaTexto } from './supabase/functions/lista/lista-texto.mjs?v=20261228-3';
const REDEEM = 'https://www.gameloft.com/redeem/asphalt-legends?playerId=u-79g1efe';
const PROMOS = 'https://yosoymitxel.github.io/promociones-tarjetas-bancos-paraguay-py/promos.json';
// Si el CDN no carga, la página funciona igual sin animaciones
const motion = await import('https://cdn.jsdelivr.net/npm/motion@11.11.13/+esm').catch(() => null);
const realtimeSdk = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm').catch(() => null);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const reveal = (sel, root = document) => {
  if (!motion || still) return;
  const els = root.querySelectorAll(sel);
  if (els.length) motion.animate(els, { opacity: [0, 1], y: [14, 0] }, { duration: .5, delay: motion.stagger(.035, { startDelay: .05 }), ease: [.22, 1, .36, 1] });
};
// Con reloj propio: la animación de motion 11 no tiene `.finished`, y así la tarjeta se saca siempre.
const fadeOut = card => {
  if (!motion || still) return;
  motion.animate(card, { opacity: 0, scale: .96 }, { duration: .18 });
  return new Promise(done => setTimeout(done, 180));
};

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {
  get: (k, d = []) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const load = n => fetch(`data/${n}.json?${Date.now() / 6e5 | 0}`).then(r => r.json()).catch(() => ({}));
const since = iso => {
  if (!iso) return '';
  const h = (Date.now() - new Date(iso)) / 36e5;
  return 'Actualizado ' + (h < 1 ? 'hace minutos' : h < 24 ? `hace ${h | 0} h` : `hace ${h / 24 | 0} d`);
};
const day = s => s ? new Date(s + 'T12:00').toLocaleDateString('es', { day: 'numeric', month: 'short' }) : '';
const store_ttl = (k, ttl) => { const c = store.get(k, null); return c && Date.now() - c.t < ttl ? c.data : null; };
const paged = (box, items, render, none, n = 12, preserve = false) => {
  let b = box.nextElementSibling; if (!b?.classList.contains('more')) { b = document.createElement('button'); b.className = 'chip more'; b.type = 'button'; box.after(b); }
  let shown = preserve ? Math.max(n, Number(box.dataset.shown) || n) : n;
  const draw = () => {
    box.dataset.shown = String(shown);
    box.innerHTML = items.slice(0, shown).map(render).join('') || none;
    b.hidden = shown >= items.length;
    b.textContent = `Ver más (${items.length - shown})`;
  };
  b.onclick = () => { shown += n; draw(); if (box.id === 'pres') syncURL(); };
  draw();
};
// Montos en ₲ con separador de miles mientras se escribe (input[data-money]), con cleave-zen
// (formatNumeral + registerCursorTracker para que el cursor no salte).
const groupDigits = digits => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const moneyOf = value => Number(String(value ?? '').replace(/\D/g, '')) || 0;
const MONEY_FORMAT = { delimiter: '.', numeralDecimalMark: ',', numeralDecimalScale: 0, stripLeadingZeroes: true };
const formatMoneyInput = el => {
  const cz = window.cleaveZen;
  if (!cz) { el.value = groupDigits(el.value.replace(/\D/g, '')); return; }
  el.value = cz.formatNumeral(el.value, MONEY_FORMAT);
};
const setMoney = (el, n) => { el.value = n > 0 ? groupDigits(String(Math.round(n))) : ''; };
// El tracker se registra al enfocar (antes del primer input) y el formato corre después, en burbuja.
document.addEventListener('focusin', e => { const el = e.target; if (window.cleaveZen && el.matches?.('input[data-money]') && !el.CLEAVE_ZEN_cursor_tracker) window.cleaveZen.registerCursorTracker({ input: el, delimiter: '.' }); }, true);
document.addEventListener('input', e => { if (e.target.matches?.('input[data-money]')) formatMoneyInput(e.target); });
// Borrar sobre un punto de miles borra el dígito de al lado (si no, el punto vuelve y parece que no borra).
document.addEventListener('keydown', e => {
  const el = e.target;
  if (!el.matches?.('input[data-money]') || el.selectionStart !== el.selectionEnd) return;
  const at = el.selectionStart;
  if (e.key === 'Backspace' && el.value[at - 1] === '.') el.setSelectionRange(at - 1, at - 1);
  if (e.key === 'Delete' && el.value[at] === '.') el.setSelectionRange(at + 1, at + 1);
}, true);
const empty = msg => `<div class="empty">${msg}</div>`;
const icon = id => `<svg class="ic"><use href="#i-${id}"/></svg>`;
const ent = t => String(t ?? '').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const A = (href, label, cls = '') => `<a${cls ? ` class="${cls}"` : ''} href="${esc(href)}" target="_blank" rel="noopener">${label}${icon('link')}</a>`;
const fav = (href, domain, name) => `<a class="fav" href="${esc(href)}" target="_blank" rel="noopener" aria-label="${esc(name)}" title="${esc(name)}"><img src="https://www.google.com/s2/favicons?domain=${domain}&sz=64" alt="" width="20" height="20" data-fl="${esc(name[0])}"></a>`;
const im = (src, name, extra = '') => src ? `<img loading="lazy" src="${esc(src)}" alt="" data-ph="${esc(name)}"${extra ? ' ' + extra : ''}>` : `<span class="ph">${esc(name)}</span>`;
// Imagen rota: tarjeta con el nombre en lugar del ícono roto
addEventListener('error', e => {
  const i = e.target; if (i?.tagName !== 'IMG') return;
  if (i.dataset.fl) { const f = document.createElement('b'); f.textContent = i.dataset.fl; i.replaceWith(f); return; }
  // Miniatura de wishlist: el contenedor queda y muestra la inicial.
  const thumb = i.closest('.wish-thumb');
  if (thumb) { thumb.classList.add('wish-placeholder'); i.replaceWith((i.dataset.ph || '?')[0].toUpperCase()); return; }
  const ph = document.createElement('span'); ph.className = 'ph';
  ph.textContent = i.dataset.ph || (() => { try { return new URL(i.src).hostname.replace(/^www\\./, ''); } catch { return ''; } })();
  i.replaceWith(ph);
}, true);
// Fin de oferta: cuenta regresiva que se refresca sola
const endAt = b => b.endAt ? new Date(/(Z|[+-]\d\d:?\d\d)$/.test(b.endAt) ? b.endAt : b.endAt + 'Z') : b.end ? new Date(b.end + 'T23:59:59') : null;
const endInfo = t => {
  if (!t || isNaN(t)) return null;
  const ms = t - Date.now();
  if (ms <= 0) return { txt: 'Terminado', cls: 'off' };
  if (ms < 6 * 36e5) return { txt: 'Últimas horas', cls: 'hot' };
  const m = Math.floor(ms / 6e4), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60);
  return { txt: 'Termina en ' + (d ? `${d} d ${h} h` : `${h} h`), cls: ms < 48 * 36e5 ? 'soon' : '' };
};
const endTag = b => { const t = endAt(b), i = endInfo(t); return i ? `<span class="end ${i.cls}" data-end="${t.getTime()}">${i.txt}</span>` : ''; };
setInterval(() => document.querySelectorAll('[data-end]').forEach(el => { const i = endInfo(new Date(+el.dataset.end)); if (i) { el.textContent = i.txt; el.className = 'end ' + i.cls; } }), 6e4);
const num = v => { const n = typeof v === 'string' ? parseFloat(v.replace(/[^0-9.]/g, '')) : v; return Number.isFinite(n) ? n : null; };
// Snackbar: ok / error / info; con acción opcional (Deshacer, Reintentar). Máximo 3 a la vez.
const TOAST_ERR = /^(no se pud|no hay|permiso|nube|ingresá|llegaste|la contraseña|demasiados|primero|ese correo|correo o)/i;
const toast = (msg, { type, action, ms } = {}) => {
  const box = $('toasts'); if (!box) return;
  [...box.children].filter(x => x.dataset.msg === msg).forEach(x => x.remove()); // el mismo aviso no se apila
  type ||= TOAST_ERR.test(msg) ? 'error' : 'ok';
  const t = document.createElement('div');
  t.dataset.msg = msg; t.className = 'toast ' + type; t.setAttribute('role', type === 'error' ? 'alert' : 'status');
  t.innerHTML = icon(type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check') + `<span>${esc(msg)}</span>` + (action ? `<button type="button">${esc(action.label)}</button>` : '');
  const close = () => { if (t.classList.contains('out')) return; t.classList.add('out'); setTimeout(() => t.remove(), still ? 0 : 200); };
  if (action) t.querySelector('button').onclick = () => { if (t.classList.contains('out')) return; close(); action.fn(); };
  box.append(t);
  while (box.children.length > 3) box.firstElementChild.remove();
  let timer = setTimeout(close, ms || (action || type === 'error' ? 5000 : 2600));
  t.onmouseenter = () => clearTimeout(timer);
  t.onmouseleave = () => { timer = setTimeout(close, 1800); };
};
// Nombre de lo que se tocó, para los avisos: corto, así entra en el celular.
const quoted = name => { const t = String(name || '').trim(); return '«' + (t.length > 45 ? t.slice(0, 44).replace(/\s+\S*$/, '') + '…' : t) + '»'; };
const errBox = (msg, retry) => `<div class="empty err"><span>${msg}</span>${retry ? `<button class="btn sm ghost" type="button" data-retry="${retry}">Reintentar</button>` : ''}</div>`;

const [as, fx, fr, hb, pt, cn, sh] = await Promise.all(['asphalt', 'fx', 'free', 'humble', 'playtest', 'cines', 'shoppings'].map(load));

// Pestañas por hash. #compras es el nombre visible; #tarjetas sigue funcionando (avisos viejos).
const views = ['juegos', 'tarjetas', 'cine', 'asphalt'];
const HASH = { juegos: 'juegos', tarjetas: 'compras', cine: 'cine', asphalt: 'asphalt' };
const TITLES = { juegos: 'Juegos', tarjetas: 'Compras', cine: 'Cartelera', asphalt: 'Más' };
const viewOf = h => (h = h.replace(/^#/, '')) === 'compras' ? 'tarjetas' : views.includes(h) ? h : 'juegos';
let curView = viewOf(location.hash);
const route = () => {
  const v = curView = viewOf(location.hash);
  views.forEach(id => $('v-' + id).classList.toggle('on', id === v));
  document.documentElement.dataset.view = v;
  document.querySelectorAll('.tabs a').forEach(a => viewOf(a.hash) === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  reveal(['.hero', '.row-head', '.code', '.tile', '.game', '.promo'].map(c => `#v-${v} ${c}`).join());
  if (v === 'tarjetas') getPromos().then(drawBanks);
  ficha = parseGameHash(location.hash) ? location.hash : '';
  syncURL();
  scrollTo({ top: 0 });
  if (ficha) openGame(parseGameHash(ficha)); else $('gameSheet').close();
};
addEventListener('hashchange', route);
// Estado compartible en la URL (GET): cada sección escribe solo sus parámetros.
const urlState = {};
let ficha = ''; // enlace del juego abierto, para que recargar o copiar la dirección lo conserve
const syncURL = () => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(urlState[curView]?.() || {})) if (v !== '' && v != null && v !== false) p.set(k, v === true ? '1' : v);
  const qs = p.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + (ficha || '#' + HASH[curView]));
  const what = p.get('q') || p.get('juego') || p.get('local') || p.get('genero') || p.get('cadena');
  document.title = (what ? what + ' · ' : '') + TITLES[curView] + ' · Mbovypa';
};
const share = async (data, done = 'Enlace copiado') => {
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return void await navigator.share(data);
    await navigator.clipboard.writeText((data.text ? data.text + '\n' : '') + data.url);
    toast(done);
    return true;
  } catch (e) { if (e?.name !== 'AbortError') toast('No se pudo copiar el enlace'); }
};
const shareNow = () => { syncURL(); return share({ title: document.title, url: location.href }); };
// Botón de una tarjeta: el enlace abre la ficha de ese juego en el panel, no la tienda.
const shareBtn = (name, text, hash) => `<button class="hide give" type="button" data-give="${esc(text)}" data-hash="${esc(hash)}" data-name="${esc(name)}" aria-label="Compartir ${esc(name)}" title="Compartir">${icon('share')}</button>`;
document.addEventListener('click', async e => {
  if (e.target.closest('[data-share]')) return shareNow();
  const b = e.target.closest('[data-give]');
  if (!b) return;
  const copied = await share({ title: b.dataset.name, text: b.dataset.give, url: new URL('./' + b.dataset.hash, location.href.split(/[?#]/)[0]).href }, 'Copiado ' + quoted(b.dataset.name));
  // Con la ficha abierta el aviso queda detrás: lo dice el propio botón.
  const label = copied && b.querySelector('span'); if (label) label.textContent = 'Copiado';
});
const startParams = new URLSearchParams(location.search);

let buyArea = 'products';
const setBuyArea = area => {
  const activeArea = buyArea = area === 'stores' ? 'stores' : 'products';
  document.querySelectorAll('[data-buy-panel]').forEach(panel => {
    panel.hidden = panel.dataset.buyPanel !== activeArea;
  });
  document.querySelectorAll('[data-buy-view]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.buyView === activeArea));
  });
};
document.querySelector('.buy-tabs')?.addEventListener('click', event => {
  const button = event.target.closest('[data-buy-view]');
  if (!button) return;
  setBuyArea(button.dataset.buyView); syncURL();
  (buyArea === 'stores' ? $('tq') : $('pq')).q.focus({ preventScroll: true });
});


// Asphalt: el siguiente código en grande; un toque copia y abre el canje
// Perfil privado en Supabase (RLS: cada uno ve lo suyo). Sin sesión, queda en el navegador.
const SB = 'https://uxhftljmnljmtyynzyie.supabase.co', SBK = 'sb_publishable_-SUBO7VrZiXyeWFRoXzZ9Q_4Vm5xS3g';
const sb = async (path, opt = {}, tok) => {
  const r = await fetch(SB + path, { ...opt, headers: { apikey: SBK, 'Content-Type': 'application/json', ...(tok && { Authorization: 'Bearer ' + tok }), ...opt.headers } });
  const d = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) {
    const detail = d?.msg || d?.message || d?.error_description || d?.error?.message || d?.error || d?.code || r.status;
    const error = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
    error.status = r.status;
    throw error;
  }
  return d;
};
let sess = store.get('panel.sess', null);
const token = async () => {
  if (!sess) return null;
  // Compra comparte esta sesión (mismo origen): si ya la renovó, se usa la suya en vez de gastar el refresh viejo.
  const saved = store.get('panel.sess', null);
  if (saved?.refresh && saved.until > sess.until) sess = saved;
  if (Date.now() > sess.until) {
    refreshing ||= (async () => {
      try { const d = await sb('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: sess.refresh }) }); sess = { token: d.access_token, refresh: d.refresh_token, until: Date.now() + (d.expires_in - 60) * 1e3, email: d.user.email, userId: d.user.id }; store.set('panel.sess', sess); }
      catch (e) {
        // Solo se cierra la sesión si Supabase rechaza el refresh; sin red se conserva y se reintenta luego.
        const latest = store.get('panel.sess', null);
        if (latest?.refresh && latest.refresh !== sess?.refresh) sess = latest;
        else if (e.status === 400 || e.status === 401) { sess = null; store.set('panel.sess', null); }
      } finally { refreshing = null; }
    })();
    await refreshing;
    if (!sess || Date.now() > sess.until) return null;
  }
  return sess.token;
};
let refreshing = null;
const profile = { links: [], used: [], cards: [], hidden: [], steam: '', cur: 'PYG', ...store.get('panel.profile', {}) };
const saveProfile = async () => {
  store.set('panel.profile', profile);
  const t = await token(); if (!t) return false;
  const cloudProfile = { ...profile };
  delete cloudProfile.productWishlist;
  delete cloudProfile.push;
  try {
    await sb('/rest/v1/panel_profiles?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({ data: cloudProfile, updated_at: new Date().toISOString() }),
    }, t);
    return true;
  } catch (e) { toast('Nube: ' + e.message); return false; }
};
const pull = async () => {
  const t = await token(); if (!t) return;
  const [row] = await sb('/rest/v1/panel_profiles?select=data', {}, t).catch(() => []);
  if (row?.data) Object.assign(profile, row.data); else await saveProfile();
  store.set('panel.profile', profile);
};
const ensureUserId = async () => {
  const t = await token(); if (!t) return '';
  if (sess.userId) return sess.userId;
  const user = await sb('/auth/v1/user', {}, t);
  sess = { ...sess, userId: user.id, email: user.email || sess.email };
  store.set('panel.sess', sess);
  return sess.userId;
};
const upsertWishlistRows = async items => {
  const t = await token();
  if (!t) return false;
  await ensureUserId();
  const rows = items.filter(w => w?.id && String(w.id).length <= 128).map(w => ({
    item_id: String(w.id),
    item: w,
    updated_at: new Date().toISOString(),
  }));
  if (!rows.length) return true;
  await sb('/rest/v1/panel_product_wishlist?on_conflict=user_id,item_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify(rows),
  }, t);
  return true;
};
let wishlistSyncPromise = null;
const syncProductWishlist = () => {
  if (!sess) return Promise.resolve(false);
  if (wishlistSyncPromise) return wishlistSyncPromise;
  wishlistSyncPromise = (async () => {
    const t = await token();
    if (!t) return false;
    await ensureUserId();
    if (!profile.productWishlistMigrated) {
      const legacy = Array.isArray(profile.productWishlist) ? profile.productWishlist : [];
      if (legacy.length) await upsertWishlistRows(legacy);
      profile.productWishlistMigrated = true;
      await saveProfile();
    }
    const rows = await sb('/rest/v1/panel_product_wishlist?select=item_id,item&order=updated_at.asc', {}, t);
    profile.productWishlist = rows.map(row => ({ ...(row.item || {}), id: row.item_id }));
    store.set('panel.profile', profile);
    return true;
  })();
  return wishlistSyncPromise.finally(() => { wishlistSyncPromise = null; });
};
const persistWishlistItem = item => upsertWishlistRows([item]);
const persistWishlistItems = items => upsertWishlistRows(items);
const deleteWishlistItem = async itemId => {
  const t = await token();
  if (!t) return false;
  await sb('/rest/v1/panel_product_wishlist?item_id=eq.' + encodeURIComponent(itemId), { method: 'DELETE' }, t);
  return true;
};
// Volver del correo (confirmar cuenta o cambiar contraseña): el enlace trae la sesión en el hash
let recovery = false;
{
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('access_token')) {
    history.replaceState(null, '', location.pathname);
    try {
      const u = await sb('/auth/v1/user', {}, h.get('access_token'));
      sess = { token: h.get('access_token'), refresh: h.get('refresh_token'), until: Date.now() + (+h.get('expires_in') - 60) * 1e3, email: u.email, userId: u.id };
      store.set('panel.sess', sess); recovery = h.get('type') === 'recovery';
    } catch {}
  }
}
await pull();
profile.productWishlist = Array.isArray(profile.productWishlist) ? profile.productWishlist : [];
let wishlistSyncError = '';
if (sess) {
  try { await syncProductWishlist(); }
  catch (e) { wishlistSyncError = String(e?.message || e); }
}
const SITE = 'https://yosoymitxel.github.io/Web-scrapping/';
// Qué le falta al usuario para recibir avisos de wishlist y locales seguidos; drawNotify actualiza pushReady.
let pushReady = false;
const alertHint = () => !sess ? '<button class="link" data-prof>Entrá</button> para recibir avisos.'
  : !pushReady ? '<button class="link" data-prof>Activá los avisos</button> en este dispositivo.'
  : '';
const setSess = d => { sess = { token: d.access_token, refresh: d.refresh_token, until: Date.now() + (d.expires_in - 60) * 1e3, email: d.user.email, userId: d.user.id }; store.set('panel.sess', sess); };
const loginMsg = (t, ok = false) => { $('loginMsg').textContent = t; $('loginMsg').className = 'msg ' + (ok ? 'ok' : 'err'); $('loginMsg').setAttribute('role', ok ? 'status' : 'alert'); };
// Botón ojo en cada input[data-eye]
const EYE = '<svg class="eye-on" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg><svg class="eye-off" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.6 6.6A16.7 16.7 0 0 0 2.5 12s3.5 6.5 9.5 6.5a9 9 0 0 0 4.3-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
document.querySelectorAll('input[data-eye]').forEach(input => {
  const wrap = document.createElement('span'); wrap.className = 'pw';
  input.before(wrap); wrap.append(input);
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'eye'; btn.innerHTML = EYE;
  btn.setAttribute('aria-pressed', 'false'); btn.setAttribute('aria-label', 'Mostrar contraseña');
  btn.onclick = () => { const show = input.type === 'password'; input.type = show ? 'text' : 'password'; btn.setAttribute('aria-pressed', String(show)); btn.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña'); input.focus({ preventScroll: true }); };
  wrap.append(btn);
});
const validateEmail = value => {
  const email = String(value || '').trim();
  if (!email) return 'Escribí tu correo.';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(email)) return 'Ingresá un correo válido.';
  return '';
};
const validatePassword = (value, mode = 'login') => {
  const pass = String(value || '');
  if (!pass) return 'Escribí tu contraseña.';
  if (mode === 'register' && pass.length < 8) return 'Para crear la cuenta, usá al menos 8 caracteres.';
  if (mode === 'register' && (!/[A-Za-z]/.test(pass) || !/\d/.test(pass))) return 'La contraseña debe incluir al menos una letra y un número.';
  if (mode === 'login' && pass.length < 6) return 'La contraseña debe tener al menos 6 caracteres.';
  return '';
};
const authErrorMessage = (err, mode = 'login') => {
  const raw = String(err?.message || err?.error_description || err?.error || err || '').toLowerCase();
  if (/invalid login credentials|invalid_grant/.test(raw)) return 'Correo o contraseña incorrectos.';
  if (/already registered|user already exists|email_exists/.test(raw)) return 'Ese correo ya tiene una cuenta. Probá iniciar sesión.';
  if (/email not confirmed|email_not_confirmed/.test(raw)) return 'Primero confirmá tu correo desde el enlace que te enviamos.';
  if (/password.*(weak|short|characters)|weak_password/.test(raw)) return 'La contraseña no cumple los requisitos mínimos.';
  if (/rate limit|too many requests|429/.test(raw)) return 'Demasiados intentos. Esperá un momento y volvé a probar.';
  if (/invalid email|email address is invalid/.test(raw)) return 'Ingresá un correo válido.';
  if (/fetch|network|failed to connect|load failed/.test(raw)) return 'No se pudo conectar. Revisá tu conexión e intentá nuevamente.';
  if (/captcha/.test(raw)) return 'No se pudo validar el CAPTCHA. Recargá la página e intentá nuevamente.';
  return mode === 'register' ? 'No se pudo crear la cuenta. Revisá los datos e intentá nuevamente.' : 'No se pudo iniciar sesión. Revisá los datos e intentá nuevamente.';
};
const drawAcct = () => {
  $('acctLbl').textContent = sess ? sess.email.split('@')[0] : 'Entrar';
  $('login').hidden = !!sess; $('me').hidden = !sess; $('logout').hidden = !sess;
  $('meMail').textContent = sess?.email || '';
};
$('login').onsubmit = async e => {
  e.preventDefault();
  const email = e.target.email.value.trim().toLowerCase(), pass = e.target.pass.value, up = e.submitter?.value === 'up';
  const invalidEmail = validateEmail(email), invalidPassword = validatePassword(pass, up ? 'register' : 'login');
  if (invalidEmail) return loginMsg(invalidEmail);
  if (invalidPassword) return loginMsg(invalidPassword);
  e.target.pass.autocomplete = up ? 'new-password' : 'current-password';
  const submitButtons = [...e.target.querySelectorAll('button[type="submit"],button:not([type])')];
  submitButtons.forEach(button => button.disabled = true);
  const label = e.submitter.textContent;
  e.submitter.textContent = up ? 'Creando cuenta…' : 'Entrando…';
  try {
    try {
      if (up) {
        const d = await sb('/auth/v1/signup?redirect_to=' + encodeURIComponent(SITE), { method: 'POST', body: JSON.stringify({ email, password: pass }) });
        if (!d.access_token) return loginMsg('Cuenta creada. Confirmá el enlace del correo y entrá.', true);
        setSess(d);
      } else setSess(await sb('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password: pass }) }));
    } catch (err) {
      loginMsg(authErrorMessage(err, up ? 'register' : 'login'));
      return;
    }
    drawAcct();
    try {
      await pull();
      await syncProductWishlist();
      location.reload();
    } catch (err) {
      loginMsg('Sesión iniciada, pero no se pudo sincronizar: ' + String(err?.message || err));
    }
  } finally { submitButtons.forEach(button => button.disabled = false); e.submitter.textContent = label; }
};
$('forgot').onclick = async () => {
  const email = $('login').email.value.trim().toLowerCase();
  const invalid = validateEmail(email);
  if (invalid) return loginMsg(invalid);
  try {
    store.set('yx.authFrom', 'panel');
    await sb('/auth/v1/recover?redirect_to=' + encodeURIComponent(SITE), { method: 'POST', body: JSON.stringify({ email }) });
    loginMsg('Te enviamos un enlace a ' + email + '. Abrilo para elegir la contraseña nueva (mirá también en spam).', true);
  } catch (err) { loginMsg(authErrorMessage(err, 'recovery')); }
};
const passRules = () => {
  const p = $('newPass').value, q = $('newPass2').value;
  const ok = { len: p.length >= 8, letter: /[A-Za-zÀ-ÿ]/.test(p), digit: /\d/.test(p), same: !!p && p === q };
  document.querySelectorAll('#passRules [data-rule]').forEach(li => li.classList.toggle('ok', ok[li.dataset.rule]));
  return ok;
};
const passMsg = (t, type = 'err') => { $('passMsg').textContent = t; $('passMsg').className = 'msg ' + type; $('passMsg').hidden = !t; };
['newPass', 'newPass2'].forEach(id => $(id).addEventListener('input', () => { passRules(); passMsg(''); }));
$('passForm').onsubmit = async e => {
  e.preventDefault();
  const ok = passRules();
  if (!ok.len || !ok.letter || !ok.digit) return passMsg('Te falta: ' + [!ok.len && '8 caracteres', !ok.letter && 'una letra', !ok.digit && 'un número'].filter(Boolean).join(', ') + '.');
  if (!ok.same) return passMsg('Las dos contraseñas no coinciden.');
  $('setPass').disabled = true; $('setPass').textContent = 'Guardando…';
  try {
    await sb('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: $('newPass').value }) }, await token());
    $('newPass').value = $('newPass2').value = ''; passRules();
    passMsg('Contraseña cambiada. Usala también en Compra.', 'ok'); toast('Contraseña cambiada', { type: 'ok' });
  } catch (err) {
    passMsg(/same_password|different/i.test(err.message) ? 'Es la misma que ya tenías. Elegí otra.' : authErrorMessage(err, 'recovery'));
  } finally { $('setPass').disabled = false; $('setPass').textContent = 'Guardar contraseña'; }
};
$('logout').onclick = () => { sess = null; store.set('panel.sess', null); $('prof').close(); location.reload(); };
drawAcct();
if (recovery) { $('prof').showModal(); $('newPass').focus(); }

// Moneda del perfil: un solo tipo de cambio para todos los precios
const CURS = { PYG: ['₲', 0], ARS: ['AR$', 2], BRL: ['R$', 2], EUR: ['€', 2], USD: ['US$', 2] };
const cur = CURS[profile.cur] ? profile.cur : 'PYG';
const [SYM, DEC] = CURS[cur];
const R = cur === 'USD' ? 1 : fx[cur] || 0;
const fmt = n => SYM + ' ' + n.toLocaleString('es-PY', { minimumFractionDigits: DEC, maximumFractionDigits: DEC });
const gs = usd => R ? fmt(usd * R) : '';
const usdS = n => 'US$ ' + n.toLocaleString('es-PY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = usd => usd == null ? '' : R ? gs(usd) : usdS(usd);
const worth = w => { const n = num(w); return n == null ? w : money(n); };
const pygS = n => '₲ ' + Math.round(n).toLocaleString('es-PY');
// Precio de tienda (viene en guaraníes) en la moneda del perfil
const pygCur = n => cur === 'PYG' || !R || !fx.PYG ? pygS(n) : money(n / fx.PYG);
// Único formato de precio: principal en la moneda del perfil; abajo el original si difiere; mínimo solo si es menor
const priceBox = ({ usd = null, pyg = null, min = null, was = null, off = 0, extra = '' }) => {
  const u = usd ?? (pyg != null && fx.PYG ? pyg / fx.PYG : null);
  const conv = R && u != null;
  const main = conv ? money(u) : pyg != null ? pygS(pyg) : usdS(usd);
  const orig = !conv ? '' : pyg != null ? (cur === 'PYG' ? '' : pygS(pyg)) : (cur === 'USD' ? '' : usdS(usd));
  const mn = min != null && u != null && min < u && money(min) !== main ? 'mín. ' + money(min) : '';
  const wu = was == null ? null : usd != null ? was : fx.PYG ? was / fx.PYG : null;
  const wasT = wu != null && wu > u ? `<small class="was"><s>${money(wu)}</s>${off ? ` <b>-${off}%</b>` : ''}</small>` : '';
  return `<div class="px"><b class="now">${main}</b>${orig ? `<small>${orig}</small>` : ''}${wasT}${mn ? `<small class="min">${mn}</small>` : ''}${extra}</div>`;
};
// Cotización y conversor: con el perfil en dólares, el dólar se compara con el guaraní.
const [XSYM, XDEC] = CURS[cur === 'USD' ? 'PYG' : cur];
const XR = cur === 'USD' ? fx.PYG || 0 : R;
const xfmt = n => XSYM + ' ' + n.toLocaleString('es-PY', { minimumFractionDigits: XDEC, maximumFractionDigits: XDEC });
if (XR && motion && !still) motion.animate(0, XR, { duration: 1, ease: [.22, 1, .36, 1], onUpdate: v => $('rate').textContent = xfmt(v) });
else $('rate').textContent = XR ? xfmt(XR) : 'Sin cotización';
$('fxBtn').title = since(fx.at);
$('curSym').textContent = XSYM;
$('fxBtn').onclick = () => {
  const open = $('fxBox').hidden;
  $('fxBox').hidden = !open;
  $('fxBtn').setAttribute('aria-expanded', open);
  if (open) { $('usd').focus(); motion?.animate('#fxBox', { opacity: [0, 1], y: [-6, 0] }, { duration: .25 }); }
};
$('usd').oninput = e => { const usd = Number(String(e.target.value).replace(',', '.')); if (!e.target.value || !Number.isFinite(usd)) { $('pyg').value = ''; return; } XDEC ? ($('pyg').value = +(usd * XR).toFixed(XDEC)) : setMoney($('pyg'), usd * XR); };
$('pyg').toggleAttribute('data-money', !XDEC);
$('pyg').oninput = e => { const pyg = XDEC ? Number(String(e.target.value).replace(',', '.')) : moneyOf(e.target.value); $('usd').value = pyg ? (pyg / XR).toFixed(2) : ''; };

// Hoja de perfil: Steam, moneda y bancos
$('curSel').innerHTML = Object.entries(CURS).map(([k, [s]]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${k} (${s})</option>`).join('');
$('steamUser').value = profile.steam || '';
const openProf = () => { $('steamUser').value = profile.steam || ''; drawBanks(); getPromos().then(drawBanks); $('prof').showModal(); };
$('acctBtn').onclick = openProf;
document.addEventListener('click', e => { if (e.target.closest('[data-prof]')) openProf(); });
$('profHid').onclick = () => { $('prof').close(); $('hidBox').open = true; location.hash === '#asphalt' ? route() : location.hash = 'asphalt'; setTimeout(() => $('hidBox').scrollIntoView({ block: 'center' }), 50); };
$('profClose').onclick = () => $('prof').close();
$('prof').addEventListener('click', e => { if (e.target === $('prof')) $('prof').close(); });
$('profSave').onclick = () => $('prof').close();
// Steam y moneda se guardan solos al cambiarlos, como los bancos y los avisos; al cerrar se recarga para aplicarlos.
let prefsTouched = false, prefsSaving = null;
const savePrefs = () => {
  if (!prefsTouched) return;
  prefsTouched = false;
  const steam = $('steamUser').value.trim().replace(/^.*steamcommunity\.com\/(?:id|profiles)\/([^/?#]+).*$/i, '$1').replace(/\/$/, '');
  if (steam === (profile.steam || '') && $('curSel').value === profile.cur) return;
  Object.assign(profile, { steam, cur: $('curSel').value });
  prefsSaving = Promise.resolve(prefsSaving).then(saveProfile);
  toast('Guardado', { type: 'ok' });
};
['steamUser', 'curSel'].forEach(id => { $(id).addEventListener('input', () => { prefsTouched = true; }); $(id).addEventListener('change', savePrefs); });
$('prof').addEventListener('close', async () => { savePrefs(); if (prefsSaving) { await prefsSaving; location.reload(); } });
const drawLinks = () => $('links').innerHTML = profile.links.map((l, i) => `<div class="lk">${A(l.url, esc(l.name))}<button data-del="${i}" aria-label="Quitar ${esc(l.name)}">${icon('x')}</button></div>`).join('');
$('links').onclick = e => { const i = e.target.closest('[data-del]')?.dataset.del; if (i != null) { profile.links.splice(i, 1); drawLinks(); saveProfile(); } };
$('addLink').onsubmit = e => { e.preventDefault(); const name = e.target.name.value.trim(); profile.links.push({ name, url: e.target.url.value }); e.target.reset(); e.target.closest('details').open = false; drawLinks(); saveProfile(); toast('Agregaste ' + quoted(name)); };
drawLinks();

const used = new Set([...store.get('used'), ...(profile.used || [])]);
const seen = new Set(store.get('seen'));
const isNew = c => seen.size && !seen.has(c.code);
const redeemBtn = (code, cls = '') => `<button class="btn ${cls}" data-c="${esc(code)}" aria-label="Canjear ${esc(code)}">${icon('copy')}<span>Canjear</span></button>`;
const drawCodes = () => {
  const list = as.codes || [];
  const todo = list.filter(c => !used.has(c.code)).sort((a, b) => isNew(b) - isNew(a));
  const done = list.filter(c => used.has(c.code));
  const [next, ...rest] = todo;
  $('asHero').innerHTML = next
    ? `<span class="tagline" style="color:var(--mut)">${isNew(next) ? '<span class="pill ac">Nuevo</span>' : ''}${todo.length} por canjear · ${esc(since(as.at))}</span>
       <div class="big">${esc(next.code)}</div>${next.reward ? `<p class="reward">${esc(next.reward)}</p>` : ''}
       <div class="act">${redeemBtn(next.code)}</div>`
    : `<div class="big">Al día</div><p class="reward">${list.length ? 'Todos canjeados. Los nuevos aparecen acá solos.' : 'Sin datos todavía.'}</p>`;
  paged($('codes'), rest, c => `<li class="code">${isNew(c) ? '<span class="new" title="Nuevo"></span>' : ''}<b>${esc(c.code)}</b>${redeemBtn(c.code, 'sm ghost')}</li>`, '');
  $('codes').previousElementSibling.hidden = !rest.length;
  $('done').innerHTML = done.map(c => `<li class="code"><b>${esc(c.code)}</b><button class="btn sm ghost" data-undo="${esc(c.code)}">Deshacer</button></li>`).join('');
  $('doneBox').hidden = !done.length;
  $('nDone').textContent = done.length;
  $('nAs').textContent = todo.length || '';
  $('allDone').hidden = todo.length < 5;
};
drawCodes();
store.set('seen', (as.codes || []).map(c => c.code));
$('allDone').onclick = () => { (as.codes || []).forEach(c => used.add(c.code)); store.set('used', [...used]); profile.used = [...used]; saveProfile(); drawCodes(); toast('Todos marcados'); };
$('v-asphalt').addEventListener('click', async e => {
  const b = e.target.closest('button[data-c], button[data-undo]'); if (!b) return;
  if (b.dataset.c) {
    await navigator.clipboard.writeText(b.dataset.c).catch(() => {});
    window.open(REDEEM, 'gameloft');
    used.add(b.dataset.c); toast(`${b.dataset.c} copiado`);
  } else used.delete(b.dataset.undo);
  store.set('used', [...used]); profile.used = [...used]; saveProfile(); drawCodes();
  reveal('#asHero');
});

// Oculto: lo ya visto, en todos los paneles (perfil)
const hidden = new Set(profile.hidden || []);
profile.hnames ||= {};
const redrawAll = [];
const drawHidden = () => {
  const keys = [...hidden];
  $('profHid').hidden = !keys.length; $('hidBox').hidden = !keys.length; $('nHid').textContent = keys.length || '';
  $('hidList').innerHTML = keys.map(k => `<li><span>${esc(profile.hnames[k] || k.slice(1).replace(/^https?:\/\/(www\.)?/, ''))}</span><button class="link" data-show="${esc(k)}" aria-label="Mostrar ${esc(profile.hnames[k] || '')}">Mostrar</button></li>`).join('');
};
const unhide = ks => { ks.forEach(k => { hidden.delete(k); delete profile.hnames[k]; }); profile.hidden = [...hidden]; saveProfile(); drawHidden(); redrawAll.forEach(f => f()); };
$('hidList').onclick = e => { const k = e.target.dataset.show; if (k) unhide([k]); };
$('hidAll').onclick = () => { unhide([...hidden]); toast('Todo visible'); };
// Saca la tarjeta y rellena el lugar: las listas paginadas traen la siguiente; una fila que quedó vacía muestra su aviso.
const dropCard = card => {
  const box = card.parentElement; if (!box) return;
  card.remove();
  if (box.id === 'wl') drawWl(true);
  else if (box.id === 'free') drawFree();
  else if (box.id === 'promos') return drawPromos(true);
  else if (!box.children.length) return drawGames(true);
  drawFound();
};
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-hide]'); if (!b) return;
  e.preventDefault(); const k = b.dataset.hide;
  hidden.add(k); profile.hidden = [...hidden]; profile.hnames[k] = b.dataset.name || ''; saveProfile();
  drawHidden(); toast(b.dataset.name ? 'Ocultaste ' + quoted(b.dataset.name) : 'Oculto', { type: 'info', action: { label: 'Deshacer', fn: () => unhide([k]) } });
  const card = b.closest('article'); if (!card) return;
  if (card.id === 'frHero') return drawGames(true);
  await fadeOut(card);
  dropCard(card);
});
const hideBtn = (k, n = '') => `<button class="hide" data-hide="${esc(k)}" data-name="${esc(n)}" aria-label="Ocultar ${esc(n)}">${icon('x')}</button>`;
drawHidden();
// Juegos: un buscador para las cuatro listas; los filtros viajan en la dirección para compartir la vista.
const PRICE_STEPS = [5, 10, 20, 30];
const gf = {
  q: startParams.get('juego') || '', store: startParams.get('gratis') || '',
  sale: startParams.has('oferta'), low: startParams.has('minimo'),
  max: PRICE_STEPS.find(n => n === Number(startParams.get('hasta'))) || 0,
  sort: ['precio', 'nombre'].find(v => v === startParams.get('ordenar')) || '',
};
// ?steam=usuario muestra los deseados de otra persona, sin tocar el perfil ni la caché de quien mira.
let guest = startParams.get('steam') || '';
if (guest.toLowerCase() === (profile.steam || '').trim().toLowerCase()) guest = '';
urlState.juegos = () => ({ juego: gf.q, gratis: gf.store, oferta: gf.sale, minimo: gf.low, hasta: gf.max || '', ordenar: gf.sort, steam: guest });
const gameHit = name => matchesTerms(name, gf.terms);
const found = { free: 0, wl: 0, hb: 0, pt: 0 };
const GAME_SECTIONS = { free: 'Gratis', wl: 'Deseados', hb: 'Bundles', pt: 'Playtests' };
// Con una búsqueda escrita, las listas sin coincidencias se pliegan y el resumen dice dónde hay.
const drawFound = () => {
  const on = !!gf.q, hits = Object.keys(GAME_SECTIONS).filter(k => found[k]);
  Object.keys(GAME_SECTIONS).forEach(k => { $('g-' + k).hidden = on && !found[k]; });
  $('gFound').hidden = !on;
  $('gFound').innerHTML = !on ? '' : hits.length ? hits.map(k => `<a class="chip" href="#g-${k}" data-go="g-${k}">${GAME_SECTIONS[k]}<i>${found[k]}</i></a>`).join('')
    : `<div class="empty">Ningún juego coincide con «${esc(gf.q)}».<a class="btn sm ghost" href="https://store.steampowered.com/search/?term=${encodeURIComponent(gf.q)}" target="_blank" rel="noopener">Buscar en Steam${icon('link')}</a></div>`;
};
$('gFound').onclick = e => {
  const go = e.target.closest('[data-go]'); if (!go) return;
  e.preventDefault(); $(go.dataset.go).scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
};

// Juegos gratis: Steam y Epic primero; el primero de la lista va de portada
const free = (fr.items || []).filter(g => !g.end || endAt(g) > Date.now());
const groups = [...new Set(free.map(g => g.store))];
if (!groups.includes(gf.store)) gf.store = '';
const freeText = g => `${g.title} gratis en ${g.store}${g.end ? ' hasta el ' + day(g.end) : ''}`;
const freeHash = g => gameHash('gratis', g.title + ' ' + g.store);
const tile = (url, img, title, pill, sub, key, text, hash) => `<article class="tile"><a href="${esc(url)}" target="_blank" rel="noopener">
  <div class="art">${im(img, title)}${pill ? `<span class="pill">${esc(pill)}</span>` : ''}</div>
  <strong>${esc(title)}</strong>${sub ? `<span class="sub">${sub}</span>` : ''}</a>${hideBtn(key, title)}${shareBtn(title, text, hash)}</article>`;
const drawFree = () => {
  const seen = free.filter(g => !hidden.has('f' + g.url) && gameHit(g.title));
  const list = seen.filter(g => !gf.store || g.store === gf.store), [top, ...rest] = list;
  $('frChips').innerHTML = groups.length > 1 ? ['', ...groups].map(s => `<button class="chip" type="button" data-s="${esc(s)}" aria-pressed="${s === gf.store}">${esc(s || 'Todos')}<i>${s ? seen.filter(g => g.store === s).length : seen.length}</i></button>`).join('') : '';
  $('frHero').hidden = !top;
  $('frHero').innerHTML = !top ? '' : `<div class="bg">${im(top.img, top.title, 'fetchpriority="high"')}</div>
    ${hideBtn('f' + top.url, top.title)}${shareBtn(top.title, freeText(top), freeHash(top))}
    <div class="info"><span class="tagline"><span class="pill ac">Gratis</span><span class="pill">${esc(top.store)}</span>${top.worth ? `<s>${esc(worth(top.worth))}</s>` : ''}${top.end ? `<span>hasta ${day(top.end)}</span>` : ''}</span>
    <h1>${esc(top.title)}</h1><a class="btn" href="${esc(top.url)}" target="_blank" rel="noopener">Conseguir${icon('link')}</a></div>`;
  $('free').hidden = !!top && !rest.length;
  $('free').innerHTML = rest.map(g => tile(g.url, g.img, g.title, g.store, [g.worth && `<s>${esc(worth(g.worth))}</s>`, g.end && `hasta ${day(g.end)}`].filter(Boolean).join(' · '), 'f' + g.url, freeText(g), freeHash(g))).join('')
    || empty(free.length ? 'Nada en esta tienda.' : 'Sin datos todavía.');
  found.free = seen.length;
};
$('frChips').onclick = e => { const b = e.target.closest('[data-s]'); if (b) { gf.store = b.dataset.s; drawFree(); syncURL(); reveal('#free .tile'); } };

// Deseados: precio Steam (región PY) y la tienda más barata, en ₲
let games = [], wished = new Map(), wishedId = new Set(), wishedCore = new Set(), wlAt = '', wlMsg = 'Poné tu usuario de Steam en <button class="link" data-prof>Perfil</button> para ver tu lista.';
const norm = t => (t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const core = t => norm((t || '').replace(/\b(remaster(ed)?|definitive|deluxe|goty|game of the year|anniversary|complete|edition|collection|director'?s cut)\b/gi, ''));
const setGames = wl => {
  games = wl.games || [];
  wished = new Map(games.map(g => [norm(g.name), g]));
  wishedId = new Set(games.map(g => g.id));
  wishedCore = new Set(games.map(g => core(g.name)).filter(Boolean));
  wlAt = wl.at || '';
  stamps();
};
const stamps = () => {
  const set = (id, at) => { $(id).textContent = at ? since(at) : ''; };
  set('atFree', fr.at); set('atWl', wlAt); set('atHb', hb.at); set('atPt', pt.at);
};
// Lo que muestran por igual la tarjeta y la ficha de un juego de Steam.
const offerOf = g => {
  const alt = g.best && g.usd != null && g.best.usd < g.usd, usd = gamePrice(g), low = isGameLow(g);
  const where = alt ? g.best.store : 'Steam';
  return {
    alt, where, url: alt ? g.best.url : `https://store.steampowered.com/app/${g.id}`,
    px: g.free ? '<div class="px"><b class="now">Gratis</b></div>' : usd == null ? '<div class="px"><b class="now nop">Sin precio</b></div>' : priceBox({ usd, min: g.low?.usd, extra: low ? '<small class="min">Bajo el mínimo de EE. UU.</small>' : '' }),
    text: `${g.name} ${g.free ? 'gratis' : usd == null ? '' : `a ${money(usd)}${cur === 'USD' || !R ? '' : ` (${usdS(usd)})`}${!alt && g.off ? `, -${g.off}%` : ''}`} en ${where}`.replace(/ +/g, ' '),
  };
};
const steamImg = id => `https://cdn.akamai.steamstatic.com/steam/apps/${id}/capsule_231x87.jpg`;
const storesRow = g => {
  const q = encodeURIComponent(g.name);
  return `<div class="go game-store-links" aria-label="Tiendas para ${esc(g.name)}">${fav(`https://steamdb.info/app/${g.id}/`, 'steamdb.info', 'SteamDB')}${gameStoreLinks(g).map(link => fav(link.url, link.domain, `${link.name}: ${g.name}`)).join('')}${fav(`https://www.eneba.com/latam/store/all?text=${q}`, 'eneba.com', 'Eneba')}${fav(`https://www.humblebundle.com/store/search?search=${q}`, 'humblebundle.com', 'Humble')}</div>`;
};
const card = g => {
  const o = offerOf(g);
  return `<article class="game surf">
    <a class="art" href="${esc(o.url)}" target="_blank" rel="noopener" aria-label="${esc(g.name)} en ${esc(o.where)}">${im(g.img || steamImg(g.id), g.name)}${g.off ? `<span class="pill ac">-${g.off}%</span>` : ''}${o.alt ? `<span class="pill where">${esc(g.best.store)}</span>` : ''}</a>
    ${guest ? '' : hideBtn('g' + g.id, g.name)}${shareBtn(g.name, o.text, gameHash('juego', g.name, g.id))}
    <div class="body">
      <span class="name">${esc(g.name)}</span>
      ${o.px}
      ${storesRow(g)}
    </div></article>`;
};
const drawWl = (keep = false) => {
  const mine = games.filter(g => guest || !hidden.has('g' + g.id));
  const opts = { terms: gf.terms, sale: gf.sale, low: gf.low, max: gf.max, sort: gf.sort };
  const list = filterGames(mine, opts), filtered = gf.sale || gf.low || gf.max;
  $('wlTitle').textContent = guest ? 'Deseados de ' + guest : 'Deseados';
  $('wlMine').hidden = !guest;
  $('wlTools').hidden = $('wlShare').hidden = !games.length;
  // Cada número cuenta lo que quedaría al tocar ese botón, con el resto de los filtros puestos.
  for (const [id, key, label] of [['wlSale', 'sale', 'En oferta'], ['wlLow', 'low', 'Bajo el mínimo de EE. UU.']]) {
    $(id).setAttribute('aria-pressed', gf[key]);
    $(id).innerHTML = `${label}<i>${filterGames(mine, { ...opts, [key]: true }).length}</i>`;
  }
  $('wlMax').value = gf.max || ''; $('wlSort').value = gf.sort;
  $('wlClear').hidden = !filtered && !gf.sort;
  $('wlCount').textContent = filtered || gf.q ? `${list.length} de ${mine.length}` : `${mine.length} juegos`;
  found.wl = filterGames(mine, { terms: gf.terms }).length;
  paged($('wl'), list, card, empty(games.length ? 'Ninguno coincide con estos filtros.' : wlMsg), 12, keep);
};
$('wlMax').innerHTML = '<option value="">Cualquiera</option>' + PRICE_STEPS.map(n => `<option value="${n}">Hasta US$ ${n}${cur === 'USD' || !R ? '' : ` (${money(n)})`}</option>`).join('');
const changeWl = change => { Object.assign(gf, change); drawWl(); syncURL(); reveal('#wl .game'); };
$('wlSale').onclick = () => changeWl({ sale: !gf.sale });
$('wlLow').onclick = () => changeWl({ low: !gf.low });
$('wlMax').onchange = e => changeWl({ max: Number(e.target.value) });
$('wlSort').onchange = e => changeWl({ sort: e.target.value });
$('wlClear').onclick = () => { changeWl({ sale: false, low: false, max: 0, sort: '' }); $('wlSale').focus({ preventScroll: true }); };
$('wlMine').onclick = () => { guest = ''; setGames({}); syncURL(); drawGames(); loadWl(); };
// Los deseados son públicos en Steam: el enlace lleva el usuario para que se vean sin cuenta.
$('wlShare').onclick = () => {
  const user = guest || profile.steam.trim(), url = new URL(location.pathname, location.href);
  Object.entries({ ...urlState.juegos(), gratis: '', steam: user }).forEach(([k, v]) => { if (v) url.searchParams.set(k, v === true ? '1' : v); });
  url.hash = 'juegos';
  return share({ title: 'Deseados de ' + user, text: `Deseados de ${user} en Steam`, url: url.href });
};

// Bundles de Humble: juegos de portada en carrusel, deseados primero, precio y mínimo por juego
const isWished = x => wishedId.has(x.steam) || wished.has(norm(x.n)) || wishedCore.has(core(x.n));
const matchMsg = (id, n, what) => { $(id).innerHTML = !games.length ? '' : n ? `<b>${n}</b> de ${guest ? 'estos' : 'tus'} deseados ${what}` : `Ninguno de ${guest ? 'estos' : 'tus'} deseados ${what}`; $(id).classList.toggle('on', !!n); };
const bundleOf = b => {
  const gs = (b.games || []).map(g => typeof g === 'string' ? { n: ent(g) } : { ...g, n: ent(g.n) });
  return { ...b, name: ent(b.name).replace(/\s*\|\s*Humble Bundle$/i, ''), gs: gs.sort((x, y) => isWished(y) - isWished(x)), hits: gs.filter(isWished).length };
};
const bundleHash = b => gameHash('bundle', b.url.replace(/[?#].*/, '').split('/').pop());
const bundlePx = b => { const p = num(b.price), n = b.gs.length; return p ? priceBox({ usd: p, extra: n ? `<small class="pg">≈ ${money(p / n)} por juego</small>` : '' }) : ''; };
const bundleText = b => { const p = num(b.price); return `${b.name}: ${b.gs.length} juegos${p ? ` desde ${money(p)}${cur === 'USD' || !R ? '' : ` (${usdS(p)})`}` : ''} en Humble Bundle${endAt(b) ? ', hasta el ' + endAt(b).toLocaleDateString('es', { day: 'numeric', month: 'short' }) : ''}`; };
const gameLi = g => {
  const q = encodeURIComponent(g.n), id = g.steam || wished.get(norm(g.n))?.id;
  return `<li${isWished(g) ? ' class="hit"' : ''}><span class="cv">${im(g.img || (id ? steamImg(id) : ''), g.n)}</span><span class="gn">${esc(g.n)}</span><span class="gl">${fav(id ? `https://store.steampowered.com/app/${id}` : `https://store.steampowered.com/search/?term=${q}`, 'store.steampowered.com', 'Steam')}${fav(id ? `https://steamdb.info/app/${id}/` : `https://steamdb.info/search/?a=app&q=${q}`, 'steamdb.info', 'SteamDB')}</span></li>`;
};
const drawRails = () => {
const bundles = (hb.items || []).filter(b => !hidden.has('b' + b.url)).map(bundleOf)
  .map(b => ({ ...b, inside: gf.q ? b.gs.filter(g => gameHit(g.n)) : [] }))
  .filter(b => gameHit(b.name) || b.inside.length)
  .sort((a, b) => b.hits - a.hits);
found.hb = bundles.length;
matchMsg('mHb', bundles.reduce((t, b) => t + b.hits, 0), 'en bundles');
const over = b => { const t = endAt(b); return t && t < Date.now(); };
bundles.sort((a, b) => over(a) - over(b));
$('hb').innerHTML = bundles.map(b => {
  const n = b.gs.length;
  return `<article class="tile bundle surf${over(b) ? ' over' : ''}">
  <a class="art" href="${esc(b.url)}" target="_blank" rel="noopener" aria-label="${esc(b.name)}">${im(b.img, b.name)}${b.hits ? `<span class="pill ac">${b.hits} deseado${b.hits > 1 ? 's' : ''}</span>` : ''}</a>
  ${hideBtn('b' + b.url, b.name)}${shareBtn(b.name, bundleText(b), bundleHash(b))}
  <div class="body"><strong>${esc(b.name)}</strong>
  ${bundlePx(b)}
  ${endTag(b)}
  ${b.hits ? `<p class="whit">${icon('check')}${b.gs.filter(isWished).map(g => esc(g.n)).join(' · ')}</p>` : ''}
  ${n ? `<details class="inc"${b.inside.length ? ' open' : ''}><summary>${b.inside.length ? `${b.inside.length} de ${n}` : n} juegos</summary><ul class="glist">${(b.inside.length ? b.inside : b.gs).map(gameLi).join('')}</ul></details>` : ''}</div>
</article>`; }).join('') || empty('Sin datos todavía.');

// Playtests abiertos; demos solo si el juego está en deseados (deseados primero)
const pts = (pt.items || []).filter(x => !hidden.has('t' + x.id) && (x.status === 'playtest' || wishedId.has(x.id)) && gameHit(x.name))
  .sort((a, b) => wishedId.has(b.id) - wishedId.has(a.id));
found.pt = pts.length;
matchMsg('mPt', pts.filter(x => wishedId.has(x.id)).length, 'con demo o playtest');
$('pt').innerHTML = pts.map(x => tile(`https://store.steampowered.com/app/${x.id}/`, x.img, x.name, wishedId.has(x.id) ? 'Deseado' : '', x.status === 'playtest' ? 'Playtest abierto' : 'Demo', 't' + x.id, `${x.name}: ${x.status === 'playtest' ? 'playtest abierto' : 'demo'} en Steam`, gameHash('juego', x.name, x.id))).join('')
  || empty('Sin playtests ahora.');
stamps();
};
const drawGames = keep => { gf.terms = parseTerms(gf.q); drawFree(); drawWl(keep); drawRails(); drawFound(); };
redrawAll.push(() => drawGames());
$('gq').value = gf.q;
let gqTimer;
$('gq').oninput = () => { clearTimeout(gqTimer); gqTimer = setTimeout(() => { gf.q = $('gq').value.trim(); drawGames(); syncURL(); }, 150); };
drawGames();

// Ficha de un juego compartido: se abre sobre Juegos y no necesita cuenta ni la lista de quien lo mandó.
const drawSheet = ({ name, img = '', pills = [], body = '', more = '', url, label, share: text = '' }) => {
  $('gameSheetT').textContent = name;
  $('gameSheetBody').innerHTML = `${img ? `<div class="sheet-art">${im(img, name)}</div>` : ''}
    ${pills.length ? `<div class="chips">${pills.map(p => `<span class="pill ac">${esc(p)}</span>`).join('')}</div>` : ''}${body}
    <div class="tools wrap">${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}${icon('link')}</a>` : ''}${text ? `<button class="btn ghost" type="button" data-give="${esc(text)}" data-hash="${esc(ficha)}" data-name="${esc(name)}">${icon('share')}<span>Compartir</span></button>` : ''}</div>${more}`;
};
const steamSheet = g => {
  const o = offerOf(g);
  drawSheet({ name: g.name, img: g.header || g.img || steamImg(g.id), pills: g.off ? [`-${g.off}%`] : [], body: o.px + storesRow(g), url: o.url, label: 'Ver en ' + o.where, share: o.text });
};
const goneSheet = words => drawSheet({ name: 'Esta oferta ya terminó', body: '<p class="mut">El enlace es de una oferta que ya no está. Cerrá para ver las de hoy.</p>', url: 'https://store.steampowered.com/search/?term=' + encodeURIComponent(words), label: 'Buscar en Steam' });
const openGame = async ({ kind, key, id, words }) => {
  const mine = ficha;
  if (!$('gameSheet').open) $('gameSheet').showModal();
  if (kind === 'gratis') {
    const g = free.find(x => freeHash(x) === mine);
    return g ? drawSheet({ name: g.title, img: g.img, pills: ['Gratis', g.store], body: `<p class="mut">${[g.worth && `<s>${esc(worth(g.worth))}</s>`, g.end && `hasta el ${day(g.end)}`].filter(Boolean).join(' · ')}</p>`, url: g.url, label: 'Conseguir', share: freeText(g) })
      : goneSheet(key.replace(/-[^-]*$/, '').replace(/-/g, ' '));
  }
  if (kind === 'bundle') {
    const raw = (hb.items || []).find(x => bundleHash(x) === mine && !(endAt(x) < Date.now()));
    if (!raw) return goneSheet(key.replace(/-/g, ' '));
    const b = bundleOf(raw);
    return drawSheet({ name: b.name, img: b.img, body: bundlePx(b) + endTag(b), more: `<ul class="glist">${b.gs.map(gameLi).join('')}</ul>`, url: b.url, label: 'Ver en Humble', share: bundleText(b) });
  }
  const own = games.find(g => g.id === id);
  if (own) return steamSheet(own);
  const test = (pt.items || []).find(x => x.id === id);
  if (test) return drawSheet({ name: test.name, img: test.img, pills: [test.status === 'playtest' ? 'Playtest abierto' : 'Demo'], url: `https://store.steampowered.com/app/${id}/`, label: 'Ver en Steam', share: `${test.name}: ${test.status === 'playtest' ? 'playtest abierto' : 'demo'} en Steam` });
  const name = words.replace(/\b([ivx]+$|[a-z])/g, c => c.toUpperCase()) || 'Juego de Steam';
  drawSheet({ name, img: steamImg(id), body: '<p class="mut">Buscando el precio…</p>', url: `https://store.steampowered.com/app/${id}/`, label: 'Ver en Steam' });
  const g = await fetch(`${SB}/functions/v1/steam-wishlist?app=${id}`).then(r => r.ok ? r.json() : null).then(d => d?.games?.[0]).catch(() => null);
  if (ficha !== mine) return; // cerró la ficha o abrió otra mientras cargaba
  if (g) steamSheet(g);
  else drawSheet({ name, img: steamImg(id), body: '<p class="mut">No se pudo traer el precio ahora.</p>' + storesRow({ id, name }), url: `https://store.steampowered.com/app/${id}/`, label: 'Ver en Steam', share: name + ' en Steam' });
};
$('gameSheetClose').onclick = () => $('gameSheet').close();
$('gameSheet').addEventListener('click', e => { if (e.target === $('gameSheet')) $('gameSheet').close(); });
$('gameSheet').addEventListener('close', () => { if (ficha) { ficha = ''; syncURL(); } });

// Deseados desde la función de Supabase (cachea 6 h en el servidor y acá)
const loadWl = async () => {
  const user = guest || (profile.steam || '').trim();
  if (!user) return;
  const c = guest ? null : store.get('panel.wl', null);
  if (c?.user === user && c.data?.games) { setGames(c.data); drawGames(); }
  else $('wl').innerHTML = '<div class="skel"></div><div class="skel"></div>';
  try {
    const r = await fetch(`${SB}/functions/v1/steam-wishlist?user=${encodeURIComponent(user)}`);
    const d = await r.json();
    if (!r.ok || !d.games) throw new Error(d.error || r.status);
    if (user !== (guest || (profile.steam || '').trim())) return; // volvió a los suyos mientras cargaba
    if (!guest) store.set('panel.wl', { user, t: Date.now(), data: d });
    setGames(d);
  } catch (e) { if (!games.length) wlMsg = `No se pudo leer la lista de «${esc(user)}» (${esc(e.message)}). Tiene que ser pública en Steam.`; }
  drawGames(); reveal('#wl .game');
};
loadWl();

// Tarjetas: consume PromoScraper; refresco automático cada 3 h y manual bajo demanda.
const PROMO_CACHE_TTL = 3 * 36e5;
let promos;
let promoFetchFresh = false;
const getPromos = async ({ force = false } = {}) => {
  if (promos && !force) return promos;
  const hit = !force && store_ttl('panel.promos', PROMO_CACHE_TTL);
  if (hit) {
    promos = hit;
    promoFetchFresh = false;
    return promos;
  }

  const cached = store.get('panel.promos', null);
  try {
    const response = await fetch(PROMOS, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`PromoScraper HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data) || !data.length) throw new Error('PromoScraper devolvió una lista vacía o inválida.');

    promos = data;
    promoFetchFresh = true;
    store.set('panel.promos', { t: Date.now(), data });
  } catch (error) {
    console.warn('No se pudieron actualizar las promociones:', error);
    promos = Array.isArray(cached?.data) ? cached.data : undefined;
    promoFetchFresh = false;
  }
  return promos;
};
// Shopping donde está el local (listas de locales de cada shopping)
const malls = (sh.items || []).map(m => ({ name: m.name, set: new Set(m.stores.map(norm)) }));
const mall = t => malls.filter(m => m.set.has(norm(t))).map(m => m.name).join(', ');
const recent = store.get('recent');
redrawAll.push(() => lastQ && search(lastQ));
const drawRecent = () => $('recent').innerHTML = recent.map(r => `<button class="chip" data-q="${esc(r)}">${esc(r)}</button>`).join('');
// Promo de un banco que no está marcado en el perfil: se ve en gris y lo dice con palabras.
const myBanks = () => profile.cards || [];
const otherBank = bank => isMyBank(bank, myBanks()) ? '' : `<span class="no-card">Sin tarjeta ${esc(bank)}</span>`;
const promoCard = p => `<article class="promo${otherBank(p.bankShort) && ' is-other'}">
    ${p.img ? `<span class="pimgw">${im(p.img, p.title, 'class="pimg"')}</span>` : `<span class="bank" style="background:${esc(p.bankColor || '#555')}">${esc(p.bankShort)}</span>`}
    <div class="pbody"><strong>${esc(p.title)}</strong>${mall(p.title) ? `<small class="mall">${esc(mall(p.title))}</small>` : ''}
      <small>${esc([p.img ? p.bankShort : '', p.when || (p.days || []).join(', '), p.installments ? `${p.installments} cuotas` : ''].filter(Boolean).join(' · ') || (p.category || '').replace(/^\W+/, ''))}</small>${p.cards ? `<small>${esc(p.cards.join(' · '))}</small>` : ''}
      ${otherBank(p.bankShort)}</div>
    <span class="pct">${p.discount_percent ? p.discount_percent + '%' : ''}</span>${hideBtn('p' + p.id, p.title)}
    <span class="src">${A(p.href || 'https://yosoymitxel.github.io/promociones-tarjetas-bancos-paraguay-py/#p=' + encodeURIComponent(p.id || ''), 'Bases ' + esc(p.bankShort))}${A('https://www.google.com/maps/search/' + encodeURIComponent(p.title + ' ' + (mall(p.title) || 'Paraguay')), icon('pin') + 'Mapa', 'map')}${A(window.yxApps?.url('compra', { lugar: p.title }, 'calculadora') || '#', icon('calc') + 'Calcular')}</span></article>`;
let prod = {items:[], shop:'', q:''}, pendingProdFilters = null;
let lastQ = '', hits = [], bankF = '', typeF = 'desc', mallF = '', lastStoreName = '', pendingStoreFilters = null;

profile.followedStores = Array.isArray(profile.followedStores) ? profile.followedStores : [];
const normalizeStore = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Los vencidos quedan guardados pero no se muestran ni cuentan: el local se puede volver a seguir.
const activeFollows = () => profile.followedStores.filter(item => !isFollowExpired(item));
const followedStoreFor = name => activeFollows().find(item => normalizeStore(item.name) === normalizeStore(name));
// Lo que se sigue desde la búsqueda: el local exacto si coincide; si no, la palabra buscada (aviso por palabra clave).
const followTarget = () => lastStoreName ? { name: lastStoreName, kind: 'store' } : lastQ ? { name: lastQ, kind: 'keyword' } : null;
const drawStoreFollowButton = () => {
  const target = followTarget(), name = target?.name || '';
  const followed = name && followedStoreFor(name);
  $('storeFollowControls').hidden = !name;
  $('storeFollowDuration').closest('.fsel').hidden = !!followed;
  $('storeFollowAdd').textContent = followed ? 'Dejar de seguir' : 'Seguir «' + name + '»';
  $('storeFollowAdd').title = target?.kind === 'keyword' ? 'Te avisamos cuando salga una promo con esa palabra' : 'Te avisamos cuando este local tenga descuento';
  $('storeShare').hidden = !lastQ;
  $('storeFollowAdd').classList.toggle('ghost', !!followed);
  $('storeFollowAdd').setAttribute('aria-pressed', String(!!followed));
};
const drawFollowedStores = () => {
  const list = activeFollows();
  $('storeFollowSection').hidden = !list.length;
  $('storeFollowIntro').innerHTML = 'Avisa cuando un local tiene descuento o sale una promo con tu palabra clave' + (myBanks().length ? ', solo con tus bancos. ' : '. ') + alertHint();
  $('storeFollowCount').textContent = String(list.length);
  $('storeFollowList').innerHTML = list.map(item => {
    const deals = myBanksFirst(Array.isArray(item.latestDeals) ? item.latestDeals : [], myBanks());
    const others = deals.filter(deal => !isMyBank(deal.bankShort, myBanks())).length;
    const until = item.expiresAt
      ? 'hasta ' + new Date(item.expiresAt).toLocaleDateString('es-PY', { day:'numeric', month:'short', year:'numeric' })
      : 'sin vencimiento';
    const status = deals.length
      ? deals.length + (deals.length === 1 ? ' promo vigente' : ' promos vigentes') + (!others ? '' : others === deals.length ? ' de otros bancos' : ' (' + others + ' de otros bancos)')
      : item.lastCheckedAt
        ? 'Sin descuentos · ' + new Date(item.lastCheckedAt).toLocaleString('es-PY', { dateStyle:'short', timeStyle:'short' })
        : 'Sin revisar aún';
    const dealRows = deals.map(deal => {
      const detail = [deal.bankShort, ...(Array.isArray(deal.cards) ? deal.cards : []), deal.when || (Array.isArray(deal.days) ? deal.days.join(', ') : '')].filter(Boolean).join(' · ');
      return '<div class="store-follow-deal' + (otherBank(deal.bankShort) && ' is-other') + '"><div><b>' + esc(deal.title || item.name) + '</b><small>' + esc(detail || 'Descuento directo con tarjeta') + '</small>' + otherBank(deal.bankShort) + '</div><strong>' + esc(deal.discountPercent ? '-' + deal.discountPercent + '%' : deal.installments ? deal.installments + ' cuotas' : 'Promo') + '</strong>' + (deal.href ? A(deal.href, 'Bases') : '') + '</div>';
    }).join('');
    return '<article class="store-follow-card"><div class="store-follow-top"><div><b>' + esc(item.name) + (item.kind === 'keyword' ? ' <span class="follow-kind">palabra clave</span>' : '') + '</b><small>' + esc(status) + ' · ' + esc(until) + '</small></div><button class="chip" type="button" data-store-unfollow="' + esc(item.id) + '">Quitar</button></div>' + (dealRows ? '<div class="store-follow-deals">' + dealRows + '</div>' : '') + '</article>';
  }).join('');
  drawStoreFollowButton();
};
$('storeFollowAdd').onclick = async () => {
  const target = followTarget();
  if (!target) return;
  const name = target.name;
  const followed = followedStoreFor(name);
  if (followed) {
    profile.followedStores = profile.followedStores.filter(item => item !== followed);
    await saveProfile();
    drawFollowedStores();
    return toast('Dejaste de seguir ' + quoted(name), { type: 'info', action: { label: 'Deshacer', fn: async () => { profile.followedStores.unshift(followed); await saveProfile(); drawFollowedStores(); } } });
  }
  if (activeFollows().length >= 50) return toast('Llegaste al límite de 50 locales seguidos.');
  const days = Number($('storeFollowDuration').value);
  const now = new Date();
  profile.followedStores = profile.followedStores.filter(item => normalizeStore(item.name) !== normalizeStore(name)); // el vencido del mismo local se renueva
  profile.followedStores.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2),
    name,
    addedAt: now.toISOString(),
    expiresAt: days ? new Date(now.getTime() + days * 864e5).toISOString() : null,
    kind: target.kind,
    latestDeals: [],
    lastCheckedAt: null,
    notified: [],
  });
  // Lo vigente se ve ya; el aviso llega solo con promos nuevas (las de hoy quedan marcadas como vistas).
  if (Array.isArray(promos)) profile.followedStores[0] = updateFollowedStore(profile.followedStores[0], promos, new Date(), myBanks()).follow;
  const synced = await saveProfile();
  drawFollowedStores();
  toast(synced ? 'Siguiendo ' + quoted(name) : sess ? 'No se pudo sincronizar; quedó en este navegador' : 'Siguiendo ' + quoted(name) + ' en este navegador');
};
$('storeFollowList').onclick = async event => {
  const id = event.target.closest('[data-store-unfollow]')?.dataset.storeUnfollow;
  if (!id) return;
  const gone = profile.followedStores.find(item => item.id === id);
  if (!gone) return; // segundo toque mientras se guarda
  profile.followedStores = profile.followedStores.filter(item => item.id !== id);
  await saveProfile();
  drawFollowedStores();
  toast('Dejaste de seguir ' + quoted(gone?.name), { type: 'info', action: { label: 'Deshacer', fn: async () => { profile.followedStores.unshift(gone); await saveProfile(); drawFollowedStores(); } } });
};
drawFollowedStores();

const kind = p => p.discount_percent ? 'desc' : p.installments ? 'cuotas' : 'otro';
// Chips de banco: filtro con contador sobre los resultados de la búsqueda
const drawPromos = (keep = false) => {
  const all = hits.filter(p => !hidden.has('p' + p.id));
  const types = [['desc', 'Descuento'], ['cuotas', 'Cuotas'], ['', 'Todo']];
  $('pType').innerHTML = all.length ? types.map(([v, l]) => `<button class="chip" data-t="${v}" aria-pressed="${v === typeF}">${l}<i>${v ? all.filter(p => kind(p) === v).length : all.length}</i></button>`).join('') : '';
  const byType = all.filter(p => !typeF || kind(p) === typeF);
  const mallsIn = [...new Set(byType.flatMap(p => mall(p.title).split(', ').filter(Boolean)))].sort();
  $('pMall').innerHTML = mallsIn.length ? ['', ...mallsIn].map(m => `<button class="chip" data-m="${esc(m)}" aria-pressed="${m === mallF}">${esc(m || 'Todos los shoppings')}<i>${m ? byType.filter(p => mall(p.title).includes(m)).length : byType.length}</i></button>`).join('') : '';
  if (mallF && !mallsIn.includes(mallF)) mallF = '';
  const list = byType.filter(p => !mallF || mall(p.title).includes(mallF));
  const banks = [...new Set(list.map(p => p.bankShort))].sort((a, b) => isMyBank(b, myBanks()) - isMyBank(a, myBanks()) || a.localeCompare(b, 'es'));
  $('myBanks').innerHTML = list.length ? ['', ...banks].map(b => `<button class="chip" data-b="${esc(b)}" aria-pressed="${b === bankF}">${esc(b || 'Todos')}<i>${b ? list.filter(p => p.bankShort === b).length : list.length}</i></button>`).join('') : '';
  paged($('promos'), list.filter(p => !bankF || p.bankShort === bankF), promoCard, empty(`Sin promos para «${esc(lastQ)}». Probá con el nombre del banco o del shopping.`), 12, keep);
  syncURL();
};
urlState.tarjetas = () => buyArea === 'stores'
  ? { area: 'promos', local: lastQ, tipo: lastQ && typeF !== 'desc' ? typeF || 'todo' : '', banco: bankF, shopping: mallF }
  : { q: prod.q || '', estricta: $('pStrict').checked, afinar: $('pRefine').value.trim(), tienda: prod.shop, orden: $('pSort').value !== 'rel' ? $('pSort').value : '', cat: $('pCategory').value, min: $('pMinPrice').value, max: $('pMaxPrice').value, desc: $('pOff').getAttribute('aria-pressed') === 'true', ver: Number($('pres').dataset.shown) > 12 && prod.items.length ? $('pres').dataset.shown : '' };
const search = async q => {
  q = q.trim(); if (!q) return;
  lastQ = q;
  lastStoreName = '';
  drawStoreFollowButton();
  document.querySelector('#tq input').value = q;
  $('tjt').href = 'https://tarjetea.com.py/stores?q=' + encodeURIComponent(q);
  $('promoPyLink').href = 'https://yosoymitxel.github.io/promociones-tarjetas-bancos-paraguay-py/?q=' + encodeURIComponent(q);
  $('promos').innerHTML = '<div class="skel"></div><div class="skel"></div>';
  $('myBanks').innerHTML = '';
  await getPromos();
  if (!promos) { $('promos').innerHTML = errBox('No se pudieron cargar las promos. Revisá la conexión o buscá en Tarjeteá.', 'promos'); return; }

  // Busca por comercio, banco, tarjeta, descripción, categoría, vigencia y cuotas.
  hits = searchPromos(promos, q, profile.cards || []);
  const normalizedQuery = normalizePromoSearchText(q);
  lastStoreName = promos.find(p => normalizePromoSearchText(p.title) === normalizedQuery)?.title || '';
  bankF = ''; mallF = '';
  if (pendingStoreFilters) { ({ typeF, bankF, mallF } = pendingStoreFilters); pendingStoreFilters = null; }
  drawPromos();
  drawFollowedStores();
  reveal('#promos .promo');
  recent.splice(0, recent.length, q, ...recent.filter(r => normalizePromoSearchText(r) !== normalizedQuery).slice(0, 7));
  store.set('recent', recent); drawRecent();
};
// Mis tarjetas (perfil): sus promos van primero
const drawBanks = () => {
  if (!promos) return;
  const mine = new Set(profile.cards || []);
  $('profBanks').innerHTML = [...new Set(promos.map(p => p.bankShort))].sort().map(b => `<button class="chip" data-b="${esc(b)}" aria-pressed="${mine.has(b)}">${esc(b)}</button>`).join('');
};
$('profBanks').onclick = e => {
  const b = e.target.closest('[data-b]')?.dataset.b; if (!b) return;
  const mine = new Set(profile.cards || []);
  mine.has(b) ? mine.delete(b) : mine.add(b);
  profile.cards = [...mine]; saveProfile(); drawBanks();
  drawFollowedStores(); drawWishlist(); drawCinePromos(); if (prod.items.length) drawProd(true);
  if (lastQ) search(lastQ);
};
$('myBanks').onclick = e => {
  const b = e.target.closest('[data-b]')?.dataset.b; if (b == null) return;
  bankF = b; drawPromos(); reveal('#promos .promo');
};
$('promos').addEventListener('click', e => { if (e.target.closest('[data-retry="promos"]')) search(lastQ); });
$('pType').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; typeF = b.dataset.t; bankF = ''; drawPromos(); };
$('pMall').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; mallF = b.dataset.m; bankF = ''; drawPromos(); };
$('tq').onsubmit = e => { e.preventDefault(); search(e.target.q.value); };
$('refreshPromos').onclick = async () => {
  const button = $('refreshPromos');
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Actualizando…';
  try {
    await getPromos({ force: true });
    if (!promos) return toast('No se pudieron cargar las promos', { action: { label: 'Reintentar', fn: () => $('refreshPromos').click() } });
    if (lastQ) await search(lastQ);
    else drawBanks();
    promoFetchFresh ? toast('Promos actualizadas') : toast('No se pudo actualizar; se muestran las guardadas', { type: 'error' });
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
};
$('recent').onclick = e => e.target.dataset.q && search(e.target.dataset.q);
drawRecent();

route();
if (curView === 'tarjetas' && (startParams.get('area') === 'promos' || startParams.has('local'))) {
  setBuyArea('stores');
  const t = startParams.get('tipo');
  pendingStoreFilters = { typeF: t === 'todo' ? '' : t === 'cuotas' ? 'cuotas' : 'desc', bankF: startParams.get('banco') || '', mallF: startParams.get('shopping') || '' };
  if (startParams.get('local')) search(startParams.get('local')); else pendingStoreFilters = null;
  syncURL();
}

// Productos: abre el buscador de cada tienda (sin scraping)
const GENERAL = [['Rebuscate','https://rebuscate.com/?q=']];
const SHOPS = [['Nissei','https://nissei.com/py/catalogsearch/result/?q='],['Olier','https://olier.com.py/buscador?q={q}&buscar='],['Tienda Naranja','https://tiendanaranja.com.py/catalogsearch/result/?q='],['Contimarket','https://www.contimarket.com/search?Box=False&q='],['Ferrex','https://ferrex.com.py/productos?search={q}'],['Compulandia','https://www.compulandia.com.py/py/store?q='],['Compumarket','https://compumarket.com.py/buscador?q={q}'],['Visuar','https://visuar.com.py/searchiqit?s='],['Tecnoga','https://tecnoga.com.py/?post_type=product&s='],['PC House','https://www.pchouse.com.py/?s={q}&post_type=product'],['Innovagame','https://www.innovagame.com.py/busqueda?controller=search&s='],['Cellshop','https://cellshop.com.py/catalogsearch/result/?q='],['Konext','https://konext.com.py/?s={q}&post_type=product'],['Wilmar','https://wilmarcenter.com.py/?post_type=product&s='],['Mega','https://megaelectronicos.com.py/producto/buscar/?search='],['Hogar Feliz','https://www.hogarfeliz.com.py/productos?q='],['Porter','https://porter.com.py/index.php?route=product/search&search='],['Tupi','https://www.tupi.com.py/buscar?productos='],['Universo','https://universo.com.py/buscar?q={q}'],['Bristol','https://www.bristol.com.py/catalogo?q='],['Compras Paraguai','https://www.comprasparaguai.com.br/busca/?q='],['Shopping China','https://www.shoppingchina.com.py/site/search?query='],['Avanza','https://avanzagroupshop.com/?q='],['González Giménez','https://www.gonzalezgimenez.com.py/buscador?q={q}&buscar='],['MicrOfertas','https://www.micro.com.py/buscar-avanzado.php?q={q}&cat=&brand=&price_min=&price_max=&sort=newest&ref=D67ZZWYQ']];
const normalizeProductName = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const safeProductUrl = value => {
  try { const u = new URL(String(value || ''), location.href); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
};
const sameProductModel = isSameProductModel;
const storeKey = name => normalizeProductName(name);
// Estado de las tiendas: chequeo diario (data/stores-health.json) y errores de cada búsqueda (cabecera x-errors).
let storesHealth = {};
// Bloquean siempre (Cloudflare): no se consultan solas, solo enlace.
// Compumarket y Olier arman sus resultados en el navegador: quedan como enlace en "Otras tiendas", no como caídas.
// Ferrex no filtró por término en la consulta verificada; queda como enlace manual.
const NO_AUTO = ['Compulandia', 'Compras Paraguai', 'Ferrex'];
const searchErrors = new Map();
load('stores-health').then(d => { storesHealth = d?.stores || {}; if (prod.q) drawShopDirectory(prod.q, prod.items); });
const drawShopDirectory = (query, items = []) => {
  const counts = new Map();
  for (const item of items) {
    const key = storeKey(item.shop);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  const withResults = SHOPS
    .filter(([name]) => counts.has(storeKey(name)))
    .sort((a, b) => counts.get(storeKey(b[0])) - counts.get(storeKey(a[0])) || a[0].localeCompare(b[0], 'es'));
  const foundKeys = new Set(withResults.map(([name]) => storeKey(name)));
  // Sin respuesta: fallaron en esta búsqueda o el chequeo diario las marca bloqueadas/caídas.
  const downKeys = new Set([...NO_AUTO, ...(searchErrors.get(query.toLowerCase()) || []), ...Object.entries(storesHealth).filter(([, s]) => s.status === 'blocked' || s.status === 'error').map(([name]) => name)].map(storeKey));
  const unresponsive = [...GENERAL, ...SHOPS].filter(([name]) => !foundKeys.has(storeKey(name)) && downKeys.has(storeKey(name)));
  const withoutResults = [...GENERAL, ...SHOPS].filter(([name]) => !foundKeys.has(storeKey(name)) && !downKeys.has(storeKey(name)));
  const renderLinks = (stores, showCount = false) => stores.map(([name, base]) => {
    const slug = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const url = base.includes('{slug}') ? base.replace('{slug}', encodeURIComponent(slug)).replace(/\{q\}/g, encodeURIComponent(query)) : base.includes('{q}') ? base.replace('{q}', encodeURIComponent(query)) : base + encodeURIComponent(query);
    const count = counts.get(storeKey(name)) || 0;
    return '<a class="chip shop-link" href="' + esc(url) + '" target="_blank" rel="noopener" aria-label="Buscar ' + esc(query) + ' en ' + esc(name) + '">' +
      '<span>' + esc(name) + '</span>' +
      (showCount && count ? '<b class="shop-count">' + count + '</b>' : '') +
      '<svg class="ic shop-external" role="img" aria-label="Enlace externo"><use href="#i-external-link"/></svg></a>';
  }).join('');
  const group = (title, note, stores, showCount = false) => stores.length
    ? '<section class="shop-link-group"><div class="shop-link-heading"><strong>' + title + '</strong>' + (note ? '<span>' + note + '</span>' : '') + '</div><div class="chips">' + renderLinks(stores, showCount) + '</div></section>'
    : '';
  const hasResults = withResults.length > 0;
  $('plinks').innerHTML = '<div class="shop-directory" aria-label="Buscadores de tiendas">' +
    group('Con resultados', '', withResults, true) +
    group(hasResults ? 'Otras tiendas' : 'Buscar en cada tienda', hasResults ? 'Sin resultados automáticos' : '', withoutResults) +
    group('Sin respuesta automática', 'Bloquean o fallaron: buscá a mano', unresponsive) +
    '</div>';
};

const wishKey = p => safeProductUrl(p?.url) || (String(p?.shop || '') + '|' + normalizeProductName(p?.name));
const isProductWished = p => (profile.productWishlist || []).some(w => wishKey(w) === wishKey(p));
const wishSnapshot = p => ({
  name: String(p.name || ''),
  shop: String(p.shop || ''),
  price: Number(p.price) || 0,
  old: Number(p.old) || 0,
  off: offOf(p),
  url: safeProductUrl(p.url),
  img: String(p.img || ''),
});
const wishPrice = n => pygCur(Number(n) || 0);
const wishlistView = { search: '', filter: 'all', sort: 'recent' };
const wishlistBusyIds = new Set();
let wishlistRefreshingAll = false;
const wishCurrentPrice = w => Number(w?.latest?.matched?.price || w?.price) || 0;
const wishSavedDrop = w => {
  const current = wishCurrentPrice(w), saved = Number(w.price) || 0;
  return saved > current && saved > 0 ? (saved - current) / saved : 0;
};
const wishState = w => {
  const latest = w.latest || {}, current = wishCurrentPrice(w), target = Number(w.targetPrice);
  if (latest.error) return 'error';
  if (latest.missing) return 'missing';
  if (Number.isFinite(target) && target > 0 && current > 0 && current <= target) return 'target';
  if (latest.change?.direction === 'down' || wishSavedDrop(w) > 0) return 'down';
  if (latest.change?.direction === 'up' || (Number(w.price) > 0 && current > Number(w.price))) return 'up';
  return latest.checkedAt ? 'stable' : 'pending';
};
const wishStateLabel = state => ({
  error:'Error al revisar', missing:'No encontrado', target:'En objetivo',
  down:'Bajó', up:'Subió', stable:'Sin cambios', pending:'Sin revisar',
}[state] || 'Pendiente');
const wishDate = value => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('es-PY', {dateStyle:'short', timeStyle:'short'});
};
const wishHistoryMarkup = w => {
  const history = (Array.isArray(w.history) ? w.history : []).filter(entry => Number(entry.price) > 0).slice(-12);
  if (history.length < 2) return '';
  const values = history.map(entry => Number(entry.price));
  const min = Math.min(...values), max = Math.max(...values), range = Math.max(1, max - min);
  const bars = history.map(entry => {
    const height = Math.round(7 + ((Number(entry.price) - min) / range) * 29);
    return '<i style="height:' + height + 'px" title="' + esc(wishPrice(entry.price) + ' · ' + wishDate(entry.at)) + '"></i>';
  }).join('');
  return '<div class="wish-history"><div class="wish-history-copy"><b>Historial</b><small>Mínimo: ' + wishPrice(min) + '</small></div><div class="wish-history-bars" role="img" aria-label="Historial de ' + wishPrice(values[0]) + ' a ' + wishPrice(values[values.length - 1]) + '">' + bars + '</div></div>';
};
const wishOffer = (offer, currentPrice, offerKey) => {
  const href = safeProductUrl(offer.url);
  const saving = currentPrice > Number(offer.price) ? currentPrice - Number(offer.price) : 0;
  const tracked = isProductWished(offer);
  return '<div class="wish-offer"><a href="' + esc(href || '#') + '" target="_blank" rel="noopener" title="Abrir en ' + esc(offer.shop) + '"><span><b>' + esc(offer.shop) + '</b><small>' + esc(offer.name) + (saving ? ' · ahorrás ' + wishPrice(saving) : '') + '</small></span><strong>' + wishPrice(offer.price) + '</strong></a>' +
    '<button class="chip wish-offer-follow" type="button" data-wish-offer="' + esc(offerKey) + '"' + (tracked ? ' aria-pressed="true" disabled' : '') + ' aria-label="' + esc((tracked ? 'Ya seguís ' : 'Seguir precio de ') + offer.name + ' en ' + offer.shop) + '">' + (tracked ? 'Siguiendo' : 'Seguir') + '</button></div>';
};
const wishCard = w => {
  const latest = w.latest || {}, current = latest.matched || w;
  const currentPrice = Number(current.price) || Number(w.price) || 0;
  const savedPrice = Number(w.price) || 0, targetPrice = Number(w.targetPrice) || 0;
  const state = wishState(w);
  const statusStyle = state === 'target' ? ' target' : state === 'down' ? ' good' : ['up','missing','error'].includes(state) ? ' warn' : '';
  const href = safeProductUrl(current.url) || safeProductUrl(w.url);
  const thumb = w.img
    ? '<img src="' + esc(w.img) + '" alt="" width="58" height="58" data-ph="' + esc(w.name) + '" loading="lazy" referrerpolicy="no-referrer">'
    : esc((w.name || '?')[0].toUpperCase());
  const delta = savedPrice > 0 && currentPrice > 0 ? savedPrice - currentPrice : 0;
  const deltaText = delta > 0 ? '<span class="wish-price-delta good" aria-label="Bajó frente al precio guardado">↓ ' + wishPrice(delta) + '</span>'
    : delta < 0 ? '<span class="wish-price-delta warn" aria-label="Subió frente al precio guardado">↑ ' + wishPrice(Math.abs(delta)) + '</span>'
    : '';
  const targetNote = !targetPrice ? ''
    : currentPrice <= targetPrice ? 'Objetivo alcanzado'
    : 'Faltan ' + wishPrice(currentPrice - targetPrice);
  const offers = Array.isArray(latest.offers) ? latest.offers : (Array.isArray(latest.sameProduct) ? latest.sameProduct : []);
  const offersMarkup = offers.length ? '<div class="wish-offers"><b>En otras tiendas</b>' + offers.slice(0,4).map((offer, i) => wishOffer(offer, currentPrice, w.id + '|' + i)).join('') + '</div>' : '';
  const cardDeals = Array.isArray(promos) ? cardDealsForShop(promos, current.shop || w.shop, myBanks()) : myBanksFirst(latest.cardDeals || [], myBanks());
  const cardMarkup = currentPrice && cardDeals.length ? '<div class="wish-offers"><b>Con tarjeta</b>' + cardDeals.map(d =>
    '<div class="store-follow-deal' + (otherBank(d.bankShort) && ' is-other') + '"><div><b>' + wishPrice(Math.round(currentPrice * (100 - d.discountPercent) / 100)) + '</b><small>' + esc([d.bankShort, d.when || d.days.join(', ')].filter(Boolean).join(' · ')) + '</small>' + otherBank(d.bankShort) + '</div><strong>-' + d.discountPercent + '%</strong>' + (d.href ? A(d.href, 'Bases') : '') + '</div>').join('') + '</div>' : '';
  const updated = latest.checkedAt ? 'Revisado ' + wishDate(latest.checkedAt) : '';
  const targetValue = targetPrice > 0 ? groupDigits(String(Math.round(targetPrice))) : '';
  const busy = wishlistBusyIds.has(String(w.id));
  return '<article class="wish-card" data-wish-card="' + esc(w.id) + '">' +
    '<div class="wish-card-head">' +
      (href ? '<a class="wish-thumb" href="' + esc(href) + '" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">' + thumb + '</a>' : '<span class="wish-thumb wish-placeholder" aria-hidden="true">' + thumb + '</span>') +
      '<div class="wish-title-group"><div class="wish-card-title">' + (href ? '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(w.name) + '</a>' : esc(w.name)) + '</div>' +
      '<div class="wish-card-meta"><span>' + esc(current.shop || w.shop) + '</span></div>' +
      '<span class="wish-card-state' + statusStyle + '">' + wishStateLabel(state) + '</span></div>' +
    '</div>' +
    '<div class="wish-pricing"><div><strong class="wish-current-price">' + wishPrice(currentPrice) + '</strong>' + (savedPrice && savedPrice !== currentPrice ? '<small>Antes: ' + wishPrice(savedPrice) + '</small>' : '') + '</div>' + deltaText + '</div>' +
    '<div class="wish-target"><div class="wish-target-top"><b>Avisame si baja de' + (cur === 'PYG' ? '' : ' (en ₲)') + '</b>' + (targetNote ? '<small>' + esc(targetNote) + '</small>' : '') + '</div>' +
      '<form class="wish-target-form" data-wish-target="' + esc(w.id) + '">' +
      '<input name="targetPrice" type="text" inputmode="numeric" data-money autocomplete="off" placeholder="Ej. 350.000" aria-label="Precio objetivo en guaraníes para ' + esc(w.name) + '" value="' + targetValue + '">' +
      '<button class="chip" type="submit">Guardar</button>' + (targetPrice ? '<button class="chip" type="button" data-wish-target-clear="' + esc(w.id) + '">Quitar</button>' : '') +
      '</form></div>' +
    wishHistoryMarkup(w) + cardMarkup + offersMarkup +
    '<div class="wish-card-footer"><small>' + esc(latest.error ? 'Falló la revisión: ' + latest.error : updated) + '</small>' +
    '<div class="wish-card-actions"><button class="chip" type="button" data-wish-refresh="' + esc(w.id) + '"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Revisando…' : 'Revisar') + '</button><button class="chip" type="button" data-wish-remove="' + esc(w.id) + '"' + (busy ? ' disabled' : '') + '>Quitar</button>' + calcLink(w.name, currentPrice, current.shop || w.shop) + '</div></div>' +
  '</article>';
};
let wishlistGridObserver = null;
const wishRemoving = new Set();
const layoutWishlistGrid = () => {
  const grid = $('productWishlist');
  wishlistGridObserver?.disconnect();
  if (!('ResizeObserver' in window)) {
    grid.classList.add('wish-list--fallback');
    return;
  }
  grid.classList.remove('wish-list--fallback');
  const cards = grid.querySelectorAll('.wish-card');
  if (!cards.length) return;
  wishlistGridObserver = new ResizeObserver(entries => {
    const styles = getComputedStyle(grid);
    const rowSize = Math.max(1, parseFloat(styles.gridAutoRows) || 8);
    const rowGap = Math.max(0, parseFloat(styles.rowGap) || 12);
    entries.forEach(entry => {
      const size = Array.isArray(entry.borderBoxSize) ? entry.borderBoxSize[0] : entry.borderBoxSize;
      const height = size?.blockSize || entry.target.getBoundingClientRect().height;
      const span = Math.max(1, Math.ceil((height + rowGap) / (rowSize + rowGap)));
      entry.target.style.gridRowEnd = 'span ' + span;
    });
  });
  cards.forEach(card => wishlistGridObserver.observe(card));
};
const drawWishlist = status => {
  const items = profile.productWishlist || [], states = items.map(w => wishState(w));
  const count = state => states.filter(value => value === state).length;
  $('wishSection').hidden = false;
  $('wishCount').textContent = String(items.length);
  $('wishStatTotal').textContent = String(items.length);
  $('wishStatDown').textContent = String(count('down'));
  $('wishStatTarget').textContent = String(count('target'));
  $('wishStatReview').textContent = String(count('pending') + count('missing') + count('error'));
  document.querySelectorAll('[data-wf]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.wf === wishlistView.filter)));
  $('wishClear').hidden = wishlistView.filter === 'all' && !wishlistView.search && wishlistView.sort === 'recent';
  $('wishTools').hidden = !items.length;
  $('wishEmpty').hidden = !!items.length;
  $('wishRefresh').disabled = !items.length || wishlistRefreshingAll || wishlistBusyIds.size > 0;
  $('wishRefresh').textContent = wishlistRefreshingAll ? 'Revisando…' : 'Revisar todos';
  $('wishRefresh').hidden = !items.length;
  $('wishShare').hidden = !items.length;
  const visible = items.filter(w => {
    const state = wishState(w), search = wishlistView.search;
    const offers = Array.isArray(w.latest?.offers) ? w.latest.offers : [];
    const haystack = [w.name,w.shop,w.query,w.latest?.matched?.shop,...offers.map(offer => offer.shop)].join(' ').toLocaleLowerCase('es');
    const stateMatch = wishlistView.filter === 'all' || state === wishlistView.filter
      || (wishlistView.filter === 'review' && ['pending','missing','error'].includes(state))
      || (wishlistView.filter === 'down' && wishSavedDrop(w) > 0)
      || (wishlistView.filter === 'up' && wishCurrentPrice(w) > Number(w.price));
    return stateMatch && (!search || haystack.includes(search));
  });
  const stamp = value => { const parsed = Date.parse(value || ''); return Number.isFinite(parsed) ? parsed : 0; };
  const sorters = {
    recent:(a,b) => stamp(b.addedAt)-stamp(a.addedAt),
    price:(a,b) => wishCurrentPrice(a)-wishCurrentPrice(b),
    drop:(a,b) => wishSavedDrop(b)-wishSavedDrop(a),
    name:(a,b) => String(a.name || '').localeCompare(String(b.name || ''),'es'),
    checked:(a,b) => stamp(b.latest?.checkedAt)-stamp(a.latest?.checkedAt),
  };
  visible.sort(sorters[wishlistView.sort] || sorters.recent);
  $('productWishlist').innerHTML = visible.length ? visible.map(wishCard).join('')
    : items.length ? '<div class="wish-filter-empty">Ninguno coincide. <button class="link" type="button" data-wish-reset>Limpiar filtros</button></div>' : '';
  layoutWishlistGrid();
  if (status !== undefined) $('wishStatus').textContent = status;
  else if (wishlistSyncError) $('wishStatus').textContent = 'No se pudo sincronizar: ' + wishlistSyncError;
  else $('wishStatus').textContent = items.length ? 'Se revisa solo cada 3 h.' : '';
  $('wishAlertHint').innerHTML = items.length ? alertHint() : '';
};
const addProductToWishlist = async (p, fromQuery) => {
  if (!p || isProductWished(p)) return;
  const query = fromQuery ?? $('pq').q.value.trim();
  const now = new Date().toISOString();
  const item = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2),
    query,
    name: String(p.name || ''),
    shop: String(p.shop || ''),
    url: safeProductUrl(p.url),
    img: String(p.img || ''),
    price: Number(p.price) || 0,
    old: Number(p.old) || 0,
    off: offOf(p),
    addedAt: now,
    history: [{price:Number(p.price) || 0, shop:String(p.shop || ''), url:safeProductUrl(p.url), at:now}],
    latest: null,
  };
  profile.productWishlist.unshift(item);
  try {
    const synced = sess ? await persistWishlistItem(item) : false;
    if (sess && !synced) throw new Error('La sesión expiró. Volvé a iniciar sesión.');
    await saveProfile();
    drawWishlist();
    toast('Siguiendo el precio de ' + quoted(item.name), { action: { label: 'Ver', fn: () => $('wishSection').scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) } });
  } catch (e) {
    drawWishlist('No se pudo sincronizar: ' + String(e?.message || e));
    toast('No se pudo sincronizar; quedó en este navegador');
  }
  drawProd(true);
};
// Promos con tarjeta del local donde está el producto (PromoScraper): el mejor descuento directo, o los bancos con cuotas.
const shopDeals = shop => {
  if (!promos) return [];
  const k = normalizePromoSearchText(shop);
  return promos.filter(x => !x.expired && normalizePromoSearchText(x.title) === k);
};
const cardDeal = p => {
  const deals = shopDeals(p.shop); if (!deals.length) return '';
  // Si alguno es de mis bancos, solo esos; si no hay, el de otro banco en gris.
  const own = deals.filter(d => isMyBank(d.bankShort, myBanks())), use = own.length ? own : deals;
  const best = use.filter(d => d.discount_percent > 0).sort((a, b) => b.discount_percent - a.discount_percent)[0];
  const txt = best
    ? `<b>${pygCur(p.price * (1 - best.discount_percent / 100))}</b> con ${esc(best.bankShort)} −${best.discount_percent}%`
    : `Cuotas con ${esc([...new Set(use.map(d => d.bankShort))].slice(0, 3).join(', '))}`;
  return `<button class="pdeal${own.length ? '' : ' is-other'}" type="button" data-deal="${esc(p.shop)}" title="Ver promos de ${esc(p.shop)}">${icon('card')}<span>${txt}${own.length ? '' : best ? otherBank(best.bankShort) : '<span class="no-card">No son tus bancos</span>'}</span></button>`;
};
// Enlace a Compra (calculadora) con el producto, precio y local ya cargados.
const calcLink = (name, price, shop) => `<a class="chip icon-chip" href="${esc(window.yxApps?.url('compra', { producto: name, precio: price || '', lugar: shop || '' }, 'calculadora') || '#')}" target="_blank" rel="noopener" aria-label="Calcular ${esc(name)} en Compra" title="Calcular en Compra">${icon('calc')}</a>`;
// Lo que ya compraste (Compra guarda pedidos e historial en este mismo origen): "Pagaste ₲X".
let myBuysCache = null;
const myBuys = () => {
  if (myBuysCache) return myBuysCache;
  const uid = sess?.userId;
  const list = (uid && store.get('compra.shopping-list.v1.' + uid, null)) || store.get('compra.shopping-list.v1.guest', null) || profile.shoppingList || {};
  const out = [];
  (list.orders || []).forEach(o => (o.items || []).forEach(i => i.price > 0 && out.push({ name: i.name, price: i.price, shop: o.store, date: o.date })));
  (list.priceHistory || []).forEach(e => e.product && e.unitPrice > 0 && out.push({ name: e.product, price: e.unitPrice, shop: e.supermarket, date: e.date }));
  return (myBuysCache = out.filter(b => String(b.name).split(/\s+/).filter(w => w.length > 1).length >= 2)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 1500));
};
const boughtRef = p => {
  const b = myBuys().find(x => relevance(p.name, x.name) >= 0.85);
  if (!b) return '';
  const diff = p.price - b.price, cls = diff < 0 ? ' is-down' : diff > 0 ? ' is-up' : '';
  const href = window.yxApps?.url('compra', { buscar: b.name }, 'pedidos') || '#';
  return '<a class="pbought' + cls + '" href="' + esc(href) + '" target="_blank" rel="noopener" title="' + esc('Tu compra: ' + b.name) + '">Pagaste <b>' + pygCur(b.price) + '</b>' + esc((b.shop ? ' en ' + b.shop : '') + (b.date ? ' · ' + b.date : '')) + '</a>';
};
const prodCard = p => {
  const off = offOf(p);
  const tracked = isProductWished(p);
  const href = safeProductUrl(p.url);
  return '<article class="pcard' + (tracked ? ' is-wished' : '') + '">' +
    '<a class="pcard-link" href="' + esc(href || '#') + '" target="_blank" rel="noopener">' +
      '<span class="pph">' + im(p.img, p.name, 'referrerpolicy="no-referrer"') + '</span>' +
      '<span class="pname">' + esc(p.name) + '</span>' +
      priceBox({pyg:p.price, was:p.old > p.price ? p.old : null, off}) +
      '<span class="mut pshop">' + esc(p.shop) + (p.via ? ' <small class="via">vía ' + esc(p.via) + '</small>' : '') + icon('link') + '</span>' +
    '</a>' + cardDeal(p) + boughtRef(p) +
    '<div class="pcard-act"><button class="chip wish-add" type="button" data-wish-add="' + esc(String(prod.items.indexOf(p))) + '"' +
      (tracked ? ' aria-pressed="true" disabled' : ' aria-pressed="false"') + '>' +
      (tracked ? 'Siguiendo' : 'Seguir precio') + '</button>' + calcLink(p.name, p.price, p.shop) + '</div></article>';
};
async function searchProducts(q, force = false) {
  const k = q.toLowerCase(), cached = store.get('panel.prod.v8', {})[k];
  if (!force && cached && Date.now() - cached.t < 6 * 36e5) { searchErrors.set(k, cached.errors || []); return cached.data; }
  const url = 'https://uxhftljmnljmtyynzyie.supabase.co/functions/v1/products?q=' + encodeURIComponent(q) + (force ? '&refresh=1' : '');
  const r = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(r.status);
  const d = (await r.json()).filter(p => Number.isFinite(p.price) && p.price > 0);
  // "Tienda:mensaje | Tienda:mensaje" (solo en respuestas recién armadas; con caché del servidor no viene).
  const errors = (r.headers.get('x-errors') || '').split(' | ').map(e => e.split(':')[0].trim()).filter(Boolean);
  if (r.headers.get('x-cache') !== 'hit') searchErrors.set(k, errors);
  const latestCache = store.get('panel.prod.v8', {});
  latestCache[k] = {t:Date.now(), data:d, errors:searchErrors.get(k) || []};
  const keep = Object.entries(latestCache).sort((x,y) => y[1].t - x[1].t).slice(0,12);
  store.set('panel.prod.v8', Object.fromEntries(keep));
  return d;
}
const offOf = p => p.off || (p.old > p.price ? Math.round((1 - p.price / p.old) * 100) : 0);
const sorts = {rel:(a,b) => (b.rel - a.rel) || a.price - b.price, pa:(a,b) => a.price - b.price, pd:(a,b) => b.price - a.price, off:(a,b) => offOf(b) - offOf(a), n:(a,b) => a.name.localeCompare(b.name)};
const drawProd = (preservePage = false) => {
  const {items} = prod;
  myBuysCache = null;
  const shops = [...new Set(items.map(p => p.shop))].sort();
  const selectedCategory = $('pCategory').value;
  const categories = [...new Set(items.map(p => categoryOfProduct(p.name)))].sort((a,b) => a.localeCompare(b, 'es'));
  $('pCategory').innerHTML = '<option value="">Todas</option>' + categories.map(c => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
  $('pCategory').value = categories.includes(selectedCategory) ? selectedCategory : '';
  $('pChips').innerHTML = items.length ? ['', ...shops].map(n => '<button class="chip" data-s="' + esc(n) + '" aria-pressed="' + (n === prod.shop) + '">' + esc(n || 'Todas') + '<i>' + (n ? items.filter(p => p.shop === n).length : items.length) + '</i></button>').join('') : '';
  $('pTools').hidden = !items.length;
  const refineT = parseTerms($('pRefine').value);
  $('pRefine').closest('.refine').classList.toggle('on', !!$('pRefine').value.trim());
  const minPrice = $('pMinPrice').value === '' ? null : Number($('pMinPrice').value);
  const maxPrice = $('pMaxPrice').value === '' ? null : Number($('pMaxPrice').value);
  const invalidRange = minPrice !== null && maxPrice !== null && minPrice > maxPrice;
  const filtered = invalidRange ? [] : filterProducts(items, {
    shop: prod.shop,
    category: $('pCategory').value,
    minPrice: Number.isFinite(minPrice) ? minPrice : null,
    maxPrice: Number.isFinite(maxPrice) ? maxPrice : null,
    onlyOff: $('pOff').getAttribute('aria-pressed') === 'true',
  }).filter(p => matchesTerms(p.name, refineT) && (!$('pStrict').checked || matchesTerms(p.name, strictTerms(prod.q))))
    .map(p => { p.rel = relevance(p.name, prod.q); return p; })
    .sort(sorts[$('pSort').value] || sorts.rel);
  $('pResultCount').textContent = invalidRange ? 'Rango inválido' : filtered.length === items.length ? items.length + ' productos' : filtered.length + ' de ' + items.length;
  paged(
    $('pres'),
    filtered,
    prodCard,
    invalidRange ? empty('El mínimo supera al máximo.') : $('pRefine').value.trim() || $('pStrict').checked ? empty('Ningún título coincide. <button class="link" type="button" data-unrefine>Quitar afinado y estricta</button>') : empty('Ningún producto con estos filtros.'),
    12,
    preservePage
  );
  syncURL();
};
const findWishlistProduct = findWishlistMatch;
const recentProd = store.get('recentProd');
const drawRecentProd = () => $('pRecent').innerHTML = recentProd.map(r => `<button class="chip" type="button" data-q="${esc(r)}">${esc(r)}</button>`).join('');
const rememberProd = q => {
  const k = q.toLocaleLowerCase('es');
  recentProd.splice(0, recentProd.length, q, ...recentProd.filter(r => r.toLocaleLowerCase('es') !== k).slice(0, 7));
  store.set('recentProd', recentProd); drawRecentProd();
};
$('pRecent').onclick = e => { const q = e.target.closest('[data-q]')?.dataset.q; if (q) { $('pq').q.value = q; $('pq').requestSubmit(); } };
drawRecentProd();
// Rango de precio: dos sliders sobre una pista, escala logarítmica (los precios van de miles a decenas de millones)
let priceLo = 0, priceHi = 0;
const toPrice = v => Math.round(Math.exp(Math.log(priceLo) + (Math.log(priceHi) - Math.log(priceLo)) * v / 1000) / 1000) * 1000;
const toPos = n => priceHi > priceLo ? Math.round(1000 * (Math.log(n) - Math.log(priceLo)) / (Math.log(priceHi) - Math.log(priceLo))) : 0;
const shortGs = n => cur !== 'PYG' && R && fx.PYG ? SYM + ' ' + Math.round(n / fx.PYG * R).toLocaleString('es-PY') : n >= 1e6 ? '₲ ' + (n / 1e6).toLocaleString('es-PY', { maximumFractionDigits: 1 }) + ' M' : '₲ ' + Math.round(n / 1e3).toLocaleString('es-PY') + ' mil';
const paintRange = () => {
  const a = +$('pMinR').value, b = +$('pMaxR').value;
  $('pRangeFill').style.left = a / 10 + '%'; $('pRangeFill').style.right = (100 - b / 10) + '%';
  $('pRangeOut').textContent = priceHi ? shortGs(a ? toPrice(a) : priceLo) + ' – ' + shortGs(b < 1000 ? toPrice(b) : priceHi) : '';
};
const setRangeBounds = items => {
  const ps = items.map(p => p.price).filter(n => n > 0);
  priceLo = Math.max(1000, Math.min(...ps)); priceHi = Math.max(priceLo + 1000, Math.max(...ps));
  const mn = +$('pMinPrice').value, mx = +$('pMaxPrice').value;
  $('pMinR').value = mn ? Math.max(0, toPos(mn)) : 0;
  $('pMaxR').value = mx ? Math.min(1000, toPos(mx)) : 1000;
  $('pRange').hidden = ps.length < 2;
  paintRange();
};
const onRange = which => {
  let a = +$('pMinR').value, b = +$('pMaxR').value;
  if (a > b - 20) { if (which === 'min') $('pMinR').value = a = Math.max(0, b - 20); else $('pMaxR').value = b = Math.min(1000, a + 20); }
  $('pMinPrice').value = a > 0 ? toPrice(a) : '';
  $('pMaxPrice').value = b < 1000 ? toPrice(b) : '';
  paintRange(); drawProd();
};
const runWithLimit = async (items, limit, task) => {
  let cursor = 0;
  const workers = Array.from({length:Math.min(limit,items.length)}, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      await task(items[index]);
    }
  });
  await Promise.all(workers);
};
const refreshProductWishlist = async targetIds => {
  const allItems = profile.productWishlist || [];
  const selected = targetIds ? new Set(targetIds.map(String)) : null;
  const items = selected ? allItems.filter(item => selected.has(String(item.id))) : allItems;
  if (!items.length) return;

  wishlistRefreshingAll = !selected;
  items.forEach(item => wishlistBusyIds.add(String(item.id)));
  let finalMessage = '';
  drawWishlist(selected ? 'Revisando…' : 'Revisando ' + items.length + ' productos…');

  try {
    const queries = new Map();
    for (const item of items) {
      const query = String(item.query || item.name || '').trim();
      if (query) queries.set(query.toLowerCase(),query);
    }
    const results = new Map();
    await runWithLimit([...queries.values()],3,async query => {
      try { results.set(query.toLowerCase(),{items:await searchProducts(query,true),error:''}); }
      catch (error) { results.set(query.toLowerCase(),{items:[],error:String(error?.message || error)}); }
    });

    const checkedAt = new Date().toISOString();
    let updated=0,missing=0,failed=0;
    for (const item of items) {
      const key = String(item.query || item.name || '').trim().toLowerCase();
      const result = results.get(key);
      if (!result || result.error) {
        item.latest = {...(item.latest || {}),checkedAt,error:result?.error || 'No se pudo consultar esta búsqueda.'};
        failed++;
        continue;
      }
      const found = findWishlistProduct(result.items,item);
      if (!found) {
        item.latest = {...(item.latest || {}),checkedAt,missing:true,error:''};
        missing++;
        continue;
      }
      const priceState = analyzeWishlistPrice(item,found,checkedAt);
      const offers = findComparableOffers(result.items,found,4).map(wishSnapshot);
      item.history = priceState.history;
      item.latest = {
        ...(item.latest || {}),
        checkedAt,
        matched:wishSnapshot(found),
        offers,
        lowestPrice:priceState.lowestPrice,
        targetReached:priceState.targetReached,
        missing:false,
        error:'',
        change:priceState.change,
      };
      updated++;
    }

    if (sess) {
      const synced = await persistWishlistItems(items);
      if (!synced) throw new Error('La sesión expiró. Volvé a iniciar sesión para sincronizar.');
    }
    await saveProfile();
    finalMessage = updated + ' revisado' + (updated === 1 ? '' : 's') +
      (missing ? ' · ' + missing + ' no encontrado' + (missing === 1 ? '' : 's') : '') +
      (failed ? ' · ' + failed + ' con error' : '');
    const only = selected && items.length === 1 ? quoted(items[0].name) + ': ' + (failed ? 'con error' : missing ? 'no encontrado' : 'revisado') : '';
    toast(only || finalMessage, { type: failed ? 'error' : 'ok' });
  } catch (error) {
    finalMessage = 'No se pudo revisar: ' + String(error?.message || error);
    toast(finalMessage);
  } finally {
    items.forEach(item => wishlistBusyIds.delete(String(item.id)));
    wishlistRefreshingAll = false;
    drawWishlist(finalMessage);
    drawProd(true);
  }
};
$('pres').addEventListener('click', async e => {
  const button = e.target.closest('[data-wish-add]');
  if (!button) return;
  const p = prod.items[Number(button.dataset.wishAdd)];
  await addProductToWishlist(p);
});
// "Seguir" en una alternativa: la suma a la lista sin salir de la página.
$('productWishlist').addEventListener('click', async e => {
  const button = e.target.closest('[data-wish-offer]');
  if (!button) return;
  const [id, index] = button.dataset.wishOffer.split('|');
  const w = profile.productWishlist.find(x => String(x.id) === id);
  const latest = w?.latest || {};
  const offers = Array.isArray(latest.offers) ? latest.offers : (Array.isArray(latest.sameProduct) ? latest.sameProduct : []);
  const offer = offers[Number(index)];
  if (!offer) return;
  button.disabled = true; button.textContent = 'Agregando…';
  await addProductToWishlist({ shop: offer.shop, name: offer.name, price: Number(offer.price) || 0, old: offer.old, off: offer.off, url: offer.url, img: offer.img || '' }, w.query || w.name);
});
// Compartir la lista: una fila en panel_shared_lists = enlace prendido. El token lo genera la base.
const SHARED = '/rest/v1/panel_shared_lists';
let shareToken = '';
const shareUrl = () => new URL('lista.html#' + shareToken, location.href).href;
// Para una IA se copia la lista escrita, no un enlace: la mayoría no ejecuta la página.
const shareText = async () => listaTexto(await sb('/rest/v1/rpc/lista_compartida', { method: 'POST', body: JSON.stringify({ k: shareToken }) }) || []);
// El texto llega después del toque: ClipboardItem acepta la espera, también en iPhone.
const copyLater = pending => window.ClipboardItem && navigator.clipboard.write
  ? navigator.clipboard.write([new ClipboardItem({ 'text/plain': pending.then(t => new Blob([t], { type: 'text/plain' })) })])
  : pending.then(t => navigator.clipboard.writeText(t));
const drawShareList = error => {
  $('shareListBody').innerHTML = !sess ? '<p>Para crear el enlace, entrá a tu cuenta.</p><div><button class="btn sm" type="button" data-sl="login">Entrar</button></div>'
    : error ? errBox(esc(error)) + '<div><button class="btn sm ghost" type="button" data-sl="load">Reintentar</button></div>'
    : !shareToken ? '<div><button class="btn sm" type="button" data-sl="on">Crear enlace</button></div>'
    : '<div class="tools wrap"><button class="btn sm" type="button" data-sl="page">Copiar enlace</button><button class="btn sm" type="button" data-sl="text">Copiar para una IA</button>' +
      '<a class="link" href="' + esc(shareUrl()) + '" target="_blank" rel="noopener">Ver cómo queda</a></div>' +
      '<p class="mut">Si lo cambiás o lo apagás, el enlace anterior deja de andar. Para una IA se copia la lista de hoy, en texto.</p>' +
      '<div class="tools wrap"><button class="btn sm ghost" type="button" data-sl="new">Cambiar enlace</button><button class="btn sm ghost" type="button" data-sl="off">Apagar</button></div>';
};
const shareCall = async (method, query = '', body) => {
  const t = await token(); if (!t) throw new Error('La sesión expiró. Volvé a iniciar sesión.');
  const userId = await ensureUserId();
  return sb(SHARED + (method === 'POST' ? '?select=token' : '?user_id=eq.' + userId + query),
    { method, ...(method === 'POST' && { headers: { Prefer: 'return=representation' }, body: JSON.stringify({ user_id: userId }) }) }, t);
};
const shareActions = {
  load: async () => { shareToken = (await shareCall('GET', '&select=token'))[0]?.token || ''; },
  on: async () => { shareToken = (await shareCall('POST'))[0].token; },
  off: async () => { await shareCall('DELETE'); shareToken = ''; },
  new: async () => { await shareCall('DELETE'); shareToken = ''; shareToken = (await shareCall('POST'))[0].token; },
};
const runShare = async action => {
  $('shareListBody').querySelectorAll('button').forEach(b => { b.disabled = true; });
  try { await shareActions[action](); drawShareList(); }
  catch (e) { drawShareList('No se pudo: ' + String(e?.message || e)); }
};
$('wishShare').onclick = () => {
  $('shareListBody').innerHTML = '<p class="mut">Cargando…</p>';
  $('shareList').showModal();
  if (sess) runShare('load'); else drawShareList();
};
$('shareListClose').onclick = () => $('shareList').close();
$('shareListBody').addEventListener('click', async e => {
  const action = e.target.closest('[data-sl]')?.dataset.sl;
  if (action === 'login') { $('shareList').close(); return openProf(); }
  if (action !== 'page' && action !== 'text') return action && runShare(action);
  // Los avisos quedan tapados por la ventana: la respuesta va en el mismo botón.
  const button = e.target.closest('button'), label = button.textContent;
  button.disabled = true;
  try { await (action === 'page' ? navigator.clipboard.writeText(shareUrl()) : copyLater(shareText())); button.textContent = 'Copiado'; }
  catch { button.textContent = 'No se pudo copiar'; }
  setTimeout(() => { button.disabled = false; button.textContent = label; }, 1600);
});
$('productWishlist').addEventListener('submit', async e => {
  const form = e.target.closest('[data-wish-target]');
  if (!form) return;
  e.preventDefault();
  const item = profile.productWishlist.find(w => String(w.id) === String(form.dataset.wishTarget));
  const input = form.querySelector('input[name="targetPrice"]');
  const value = moneyOf(input?.value);
  if (!item || !input || !Number.isFinite(value) || value <= 0) {
    toast('Ingresá un precio mayor que cero');
    input?.focus();
    return;
  }
  const previous = {
    targetPrice:item.targetPrice,
    targetAlertedFor:item.targetAlertedFor,
    targetAlertedAt:item.targetAlertedAt,
  };
  const changed = Number(item.targetPrice) !== value;
  item.targetPrice = value;
  if (changed) {
    delete item.targetAlertedFor;
    delete item.targetAlertedAt;
  }
  try {
    if (sess) {
      const synced = await persistWishlistItem(item);
      if (!synced) throw new Error('La sesión expiró. Volvé a iniciar sesión.');
    }
    await saveProfile();
    drawWishlist();
    toast('Te avisamos si ' + quoted(item.name) + ' baja de ' + pygS(value));
  } catch (error) {
    delete item.targetPrice;
    delete item.targetAlertedFor;
    delete item.targetAlertedAt;
    Object.assign(item,previous);
    drawWishlist();
    toast('No se pudo guardar el objetivo: ' + String(error?.message || error));
  }
});
$('productWishlist').addEventListener('click', async e => {
  const refreshButton = e.target.closest('[data-wish-refresh]');
  if (refreshButton) return refreshProductWishlist([refreshButton.dataset.wishRefresh]);

  const clearTarget = e.target.closest('[data-wish-target-clear]');
  if (clearTarget) {
    const item = profile.productWishlist.find(w => String(w.id) === String(clearTarget.dataset.wishTargetClear));
    if (!item) return;
    const previous = {targetPrice:item.targetPrice,targetAlertedFor:item.targetAlertedFor,targetAlertedAt:item.targetAlertedAt};
    delete item.targetPrice; delete item.targetAlertedFor; delete item.targetAlertedAt;
    try {
      if (sess) {
        const synced = await persistWishlistItem(item);
        if (!synced) throw new Error('La sesión expiró. Volvé a iniciar sesión.');
      }
      await saveProfile();
      drawWishlist();
      toast('Quitaste el objetivo de ' + quoted(item.name), { type: 'info' });
    } catch (error) {
      Object.assign(item,previous);
      drawWishlist();
      toast('No se pudo quitar el objetivo: ' + String(error?.message || error));
    }
    return;
  }

  const button = e.target.closest('[data-wish-remove]');
  if (!button) return;
  const removeId = String(button.dataset.wishRemove);
  if (wishRemoving.has(removeId)) return; // la nube tarda: un segundo toque no repite el borrado ni el aviso
  wishRemoving.add(removeId);
  button.disabled = true; button.textContent = 'Quitando…';
  try {
    const synced = await deleteWishlistItem(button.dataset.wishRemove);
    if (sess && !synced) throw new Error('La sesión expiró. Volvé a iniciar sesión.');
  } catch (error) {
    wishRemoving.delete(removeId);
    drawWishlist();
    toast('No se pudo eliminar en la nube: ' + String(error?.message || error));
    return;
  }
  const removed = profile.productWishlist.find(w => String(w.id) === String(button.dataset.wishRemove));
  const card = button.closest('.wish-card');
  if (card) await fadeOut(card);
  profile.productWishlist = profile.productWishlist.filter(w => w !== removed);
  await saveProfile();
  wishRemoving.delete(removeId);
  drawWishlist();
  drawProd(true);
  toast('Dejaste de seguir ' + quoted(removed?.name), { type: 'info', action: { label: 'Deshacer', fn: async () => {
    profile.productWishlist.unshift(removed);
    try { if (sess) await persistWishlistItem(removed); } catch {}
    await saveProfile(); drawWishlist(); drawProd(true);
  } } });
});
$('wishRefresh').onclick = () => refreshProductWishlist();
$('productWishlist').addEventListener('click', e => { if (e.target.closest('[data-wish-reset]')) $('wishClear').click(); });
$('wishSearch').oninput = () => { wishlistView.search = $('wishSearch').value.trim().toLocaleLowerCase('es'); drawWishlist(); };
$('wishFilter').onchange = () => { wishlistView.filter = $('wishFilter').value; drawWishlist(); reveal('#productWishlist .wish-card'); };
document.querySelector('.wish-stats').onclick = e => {
  const f = e.target.closest('[data-wf]')?.dataset.wf; if (!f) return;
  wishlistView.filter = wishlistView.filter === f && f !== 'all' ? 'all' : f;
  $('wishFilter').value = wishlistView.filter; drawWishlist(); reveal('#productWishlist .wish-card');
};
$('wishSort').onchange = () => { wishlistView.sort = $('wishSort').value; drawWishlist(); };
$('wishClear').onclick = () => {
  wishlistView.search=''; wishlistView.filter='all'; wishlistView.sort='recent';
  $('wishSearch').value=''; $('wishFilter').value='all'; $('wishSort').value='recent';
  drawWishlist();
};
drawWishlist();
let realtimeClient = null;
const startWishlistRealtime = async () => {
  if (!sess || !realtimeSdk?.createClient) return;
  try {
    const userId = await ensureUserId();
    if (!userId) return;
    realtimeClient = realtimeSdk.createClient(SB, SBK, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    realtimeClient.realtime.setAuth(await token());
    realtimeClient.channel('panel-wishlist-' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'panel_product_wishlist' }, async payload => {
        const owner = payload.new?.user_id || payload.old?.user_id;
        if (owner && owner !== userId) return;
        try {
          await syncProductWishlist();
          drawWishlist();
          drawProd(true);
        } catch (e) {
          wishlistSyncError = String(e?.message || e);
          drawWishlist();
        }
      })
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          console.warn('realtime', status, error?.message || '');
        }
      });
  } catch (e) {
    console.warn('realtime', e?.message || e);
  }
};
if (sess) startWishlistRealtime();
addEventListener('focus', async () => {
  if (!sess) return;
  try { await syncProductWishlist(); drawWishlist(); drawProd(true); }
  catch (e) { wishlistSyncError = String(e?.message || e); drawWishlist(); }
});
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !sess) return;
  try { await syncProductWishlist(); drawWishlist(); drawProd(true); }
  catch (e) { wishlistSyncError = String(e?.message || e); drawWishlist(); }
});
$('pSort').onchange = () => drawProd();
$('pCategory').onchange = () => drawProd();
let refineTimer;
$('pRefine').oninput = () => { clearTimeout(refineTimer); refineTimer = setTimeout(() => drawProd(), 160); };
$('pRefine').onfocus = () => { $('pRefineHelp').hidden = false; };
$('pRefine').onblur = () => { $('pRefineHelp').hidden = true; };
$('pRefine').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
try { $('pStrict').checked = startParams.has('estricta') ? startParams.get('estricta') === '1' : localStorage.getItem('panel.strict') === '1'; } catch {}
$('pStrict').onchange = () => { try { localStorage.setItem('panel.strict', $('pStrict').checked ? '1' : '0'); } catch {} if (prod.items.length) { drawProd(); reveal('#pres .pcard'); } else syncURL(); };
$('pMinR').oninput = () => onRange('min');
$('pMaxR').oninput = () => onRange('max');
$('pOff').onclick = e => { const b = e.currentTarget; b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); drawProd(); };
$('pChips').onclick = e => { const n = e.target.closest('[data-s]')?.dataset.s; if (n == null) return; prod.shop = n; drawProd(); reveal('#pres .pcard'); };

// La X del input type=search debe limpiar también el estado que escribe ?q= en la URL.
const clearProductQuery = () => {
  const input = $('pq').q;
  if (input.value.trim()) return;
  if (!prod.q && !new URLSearchParams(location.search).has('q')) return;
  prod = { items: [], shop: '', q: '' };
  pendingProdFilters = null;
  $('pStrict').checked = false;
  $('pRefine').value = '';
  $('pCategory').value = '';
  $('pMinPrice').value = '';
  $('pMaxPrice').value = '';
  $('pSort').value = 'rel';
  $('pOff').setAttribute('aria-pressed', 'false');
  $('pResultCount').textContent = '';
  $('pTools').hidden = true;
  $('pChips').innerHTML = '';
  $('pres').innerHTML = '';
  $('pres').hidden = true;
  if ($('pres').nextElementSibling?.classList.contains('more')) $('pres').nextElementSibling.hidden = true;
  $('plinks').innerHTML = '';
  syncURL();
};
// Escanear un código de barras: precios en tiendas (Rebuscate), seguir uno o buscarlo en Mbovypa.
$('pScan').onclick = () => {
  if (!window.yxScan) return toast('El escáner todavía está cargando', { type: 'err' });
  const css = getComputedStyle(document.documentElement);
  window.yxScan.open({
    accent: css.getPropertyValue('--ac').trim(), accentText: css.getPropertyValue('--ac-tx').trim(),
    offerAction: { label: 'Seguir', run: (p, o) => addProductToWishlist({ shop: o.shop, name: p.name, price: o.price, url: o.url, img: p.image }, p.name) },
    mainAction: { label: 'Buscar en tiendas', labelEmpty: 'Buscar por número', run: p => { $('pq').q.value = p.name || p.code; $('pq').requestSubmit(); } },
  });
};
const productSearchInput = $('pq').q;
productSearchInput.addEventListener('input', clearProductQuery);
productSearchInput.addEventListener('search', clearProductQuery);
$('pq').onsubmit = async e => {
  e.preventDefault();
  const raw = e.target.q.value.trim(); if (!raw) return;
  prod = { items: [], shop: '', q: raw };
  e.target.q.blur();
  drawShopDirectory(raw, []);
  $('pCategory').value = '';
  $('pMinPrice').value = '';
  $('pRefine').value = '';
  $('pMaxPrice').value = '';
  $('pSort').value = 'rel';
  $('pOff').setAttribute('aria-pressed', 'false');
  if (pendingProdFilters) { const f = pendingProdFilters; prod.shop = f.tienda || ''; $('pSort').value = ['rel','pa','pd','off','n'].includes(f.orden) ? f.orden : 'rel'; $('pMinPrice').value = f.min || ''; $('pMaxPrice').value = f.max || ''; $('pOff').setAttribute('aria-pressed', String(f.desc === '1')); $('pRefine').value = f.afinar || ''; }
  $('pResultCount').textContent = '';
  syncURL();
  $('pTools').hidden = true;
  $('pres').hidden = false; $('pChips').innerHTML = '';
  paged($('pres'), [], prodCard, '<div class="skel"></div><div class="skel"></div><div class="skel"></div>');
  let ok = true, why = '';
  getPromos().then(() => { if (prod.items.length && $('pq').q.value.trim() === raw) drawProd(true); });
  try { prod.items = await searchProducts(raw); } catch (err) { ok = false; why = err?.name === 'TimeoutError' ? 'Las tiendas tardaron demasiado.' : !navigator.onLine ? 'Sin conexión.' : 'El comparador no respondió.'; }
  if ($('pq').q.value.trim() !== raw) return;
  drawShopDirectory(raw, ok ? prod.items : []);
  if (!ok) { pendingProdFilters = null; return paged($('pres'), [], prodCard, errBox(why + ' Buscá en cada tienda abajo.', 'prod')); }
  if (!prod.items.length) { pendingProdFilters = null; return paged($('pres'), [], prodCard, empty('Ninguna tienda devolvió «' + esc(raw) + '» con precio. Probá con menos palabras.')); }
  rememberProd(raw);
  setRangeBounds(prod.items);
  if (pendingProdFilters?.cat) { drawProd(); $('pCategory').value = pendingProdFilters.cat; }
  // ?ver=N: abre con los mismos resultados visibles que tenía quien compartió.
  const shownFromLink = Number(pendingProdFilters?.ver) || 0;
  pendingProdFilters = null;
  if (shownFromLink > 12) $('pres').dataset.shown = String(Math.min(shownFromLink, 240));
  drawProd(shownFromLink > 12); reveal('#pres .pcard');
};
$('pres').addEventListener('click', e => {
  if (e.target.closest('[data-retry="prod"]')) return $('pq').requestSubmit();
  if (e.target.closest('[data-unrefine]')) { $('pRefine').value = ''; $('pStrict').checked = false; $('pStrict').onchange(); return drawProd(); }
  const deal = e.target.closest('[data-deal]')?.dataset.deal;
  if (deal) { setBuyArea('stores'); scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); search(deal); }
});
// ?q=producto (&tienda, orden, cat, min, max, desc) abre Compras con la búsqueda y los filtros (enlace compartible)
{ const q = startParams.get('q'); if (q && !startParams.has('local')) {
  pendingProdFilters = Object.fromEntries(startParams);
  if (curView !== 'tarjetas') location.hash = 'compras'; else route();
  setBuyArea('products'); $('pq').q.value = q; $('pq').requestSubmit();
} }

const watch = await load('watch');
const onSale = (watch.items || []).filter(w => w.off);
$('watchHead').hidden = !onSale.length;
$('watch').innerHTML = onSale.map(w => `<div class="lk">${A(w.url, esc(w.name))}<span class="pill ac">-${w.off}%</span></div>`).join('');

// Cartelera: portada primero; cadena > sede, y género, con contador
const movies = cn.movies || [];
const chainOf = n => /ita[uú]/i.test(n) ? 'Itaú Cinema Pop' : /cinemark/i.test(n) ? 'Cinemark' : /cineart/i.test(n) ? 'Cineart' : 'Otros cines';
const sedeOf = n => { const t = n.replace(/^cines?\s+/i, '').replace(/^(ita[uú]\s+cinema\s?pop|ita[uú]|cinemark|cineart)\s*-?\s*/i, '').replace(/^-\s*/, '').trim() || n; return t[0].toUpperCase() + t.slice(1); };
const fl = { c: startParams.get('cadena') ?? store.get('cine2', ''), s: startParams.get('sede') || '', g: startParams.get('genero') || '' };
urlState.cine = () => ({ cadena: fl.c, sede: fl.s, genero: fl.g });
const inCine = (a, c, s) => (!c || chainOf(a.cine) === c) && (!s || sedeOf(a.cine) === s);
const hasM = (m, c, s, g) => (!g || (m.genres || []).includes(g)) && m.at.some(a => inCine(a, c, s));
const cnt = (c, s, g) => movies.filter(m => hasM(m, c, s, g)).length;
const chip = (attr, v, label, n, on) => `<button class="chip" data-${attr}="${esc(v)}" aria-pressed="${on}">${esc(label)}<i>${n}</i></button>`;
const cinesSlug = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sin-titulo';
const cinesUrl = m => 'https://yosoymitxel.github.io/cines.com.py/pelicula/' + cinesSlug(m.title) + '/';
// Promos con tarjeta para ir al cine, desde PromoScraper.
const drawCinePromos = async () => {
  await getPromos();
  const list = (promos || []).filter(p => !p.expired && /\bcine/i.test(p.title)).sort((a, b) => isMyBank(b.bankShort, myBanks()) - isMyBank(a.bankShort, myBanks()) || (b.discount_percent || 0) - (a.discount_percent || 0));
  $('cinePromos').hidden = !list.length;
  $('cinePromos').innerHTML = list.length ? '<h3>Con tarjeta</h3><div class="chips">' + list.slice(0, 8).map(p => `<a class="chip cine-deal${otherBank(p.bankShort) && ' is-other'}" href="${esc(p.href || window.yxApps?.url('promos', { q: p.title }) || '#')}" target="_blank" rel="noopener">${p.discount_percent ? `<b>−${p.discount_percent}%</b>` : ''}${esc(p.title)}<i>${isMyBank(p.bankShort, myBanks()) ? '' : 'Sin tarjeta '}${esc(p.bankShort)}${p.days?.length && !p.days.includes('Todos') ? ' · ' + esc(p.days.map(d => d.slice(0, 3)).join(' ')) : ''}</i></a>`).join('') + `<a class="chip" href="${esc(window.yxApps?.url('promos', { q: 'cine' }) || '#')}" target="_blank" rel="noopener">Ver todas${icon('link')}</a></div>` : '';
};
drawCinePromos();
const drawCine = () => {
  const chains = [...new Set(movies.flatMap(m => m.at.map(a => chainOf(a.cine))))].sort((a, b) => (a === 'Otros cines') - (b === 'Otros cines') || cnt(b, '', fl.g) - cnt(a, '', fl.g));
  if (fl.c && !chains.includes(fl.c)) fl.c = '';
  $('cineChips').innerHTML = [chip('c', '', 'Todos', cnt('', '', fl.g), !fl.c), ...chains.map(c => chip('c', c, c, cnt(c, '', fl.g), c === fl.c))].join('');
  const sedes = fl.c ? [...new Set(movies.flatMap(m => m.at.filter(a => chainOf(a.cine) === fl.c).map(a => sedeOf(a.cine))))].sort() : [];
  $('cineSede').hidden = sedes.length < 2;
  if (!sedes.includes(fl.s)) fl.s = '';
  if (fl.g && !movies.some(m => (m.genres || []).includes(fl.g))) fl.g = '';
  $('sedeSel').innerHTML = `<option value="">Todas las sedes (${cnt(fl.c, '', fl.g)})</option>` + sedes.map(x => `<option value="${esc(x)}"${x === fl.s ? ' selected' : ''}>${esc(x)} (${cnt(fl.c, x, fl.g)})</option>`).join('');
  const gens = [...new Set(movies.flatMap(m => m.genres || []))].sort((a, b) => cnt(fl.c, fl.s, b) - cnt(fl.c, fl.s, a) || a.localeCompare(b));
  $('genreChips').innerHTML = gens.length ? [chip('g', '', 'Todos los géneros', cnt(fl.c, fl.s, ''), !fl.g), ...gens.map(g => chip('g', g, g, cnt(fl.c, fl.s, g), g === fl.g))].join('') : '';
  const list = movies.filter(m => hasM(m, fl.c, fl.s, fl.g));
  paged($('movies'), list, m => {
    const at = m.at.filter(a => inCine(a, fl.c, fl.s));
    return `<article class="movie">
    <a class="poster" href="${esc(cinesUrl(m))}" target="_blank" rel="noopener" aria-label="${esc(m.title)} en Cines">${im(m.img, m.title)}</a>
    <strong>${esc(m.title)}</strong>${m.genres?.length ? `<small class="mut">${esc(m.genres.slice(0, 2).join(' · '))}</small>` : ''}
    <details class="inc"><summary>${at.length === 1 ? 'Horarios' : at.length + ' sedes'}</summary><ul>${at.map(a => `<li><span>${esc(a.cine)}</span><small>${esc(a.times.join(' · '))}</small></li>`).join('')}</ul></details>
  </article>`; }, empty('Ninguna película con esos filtros.'));
  if (curView === 'cine') syncURL();
};
$('cineChips').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; fl.c = b.dataset.c; fl.s = ''; store.set('cine2', fl.c); drawCine(); reveal('#movies .movie'); };
$('sedeSel').onchange = e => { fl.s = e.target.value; drawCine(); reveal('#movies .movie'); };
$('genreChips').onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; fl.g = b.dataset.g; drawCine(); reveal('#movies .movie'); };
drawCine();
$('cnAt').textContent = since(cn.at);

// Avisos push: una suscripción por dispositivo; la función notify también vigila bajadas de precio cada 3 h.
const VAPID = 'BG17L2huPA1iogOFzXIsFRfosZEWDv2yy7GwhwsXbKSF158zzrmVVsCRnEmFFaDC233cUqO8eP4bzAy7f_v2F7s';
const NOTIFY = [['price', 'Bajadas de precio'], ['sale', 'Deseados en oferta'], ['bundles', 'Deseados en bundles'], ['playtest', 'Deseados con demo/playtest'], ['free', 'Juegos gratis'], ['watch', 'Ofertas vigiladas'], ['stores', 'Descuentos en locales seguidos'], ['asphalt', 'Códigos de Asphalt']];
profile.notify ??= { price: true, sale: true, bundles: true, playtest: true, free: true, watch: true, stores: true, asphalt: false };
profile.notify.stores ??= true;
profile.notify.price ??= true;
const b64 = s => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
let localPushSub = null;
const savePushRecord = async subscription => {
  const t = await token();
  if (!t) throw new Error('Iniciá sesión para guardar esta suscripción.');
  await ensureUserId();
  const data = typeof subscription?.toJSON === 'function' ? subscription.toJSON() : subscription;
  if (!data?.endpoint) throw new Error('El navegador no devolvió una suscripción válida.');
  await sb('/rest/v1/panel_push_subscriptions?on_conflict=user_id,endpoint', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ endpoint: data.endpoint, subscription: data, updated_at: new Date().toISOString() }),
  }, t);
};
const removePushRecord = async endpoint => {
  const t = await token();
  if (!t || !endpoint) return;
  await sb('/rest/v1/panel_push_subscriptions?endpoint=eq.' + encodeURIComponent(endpoint), { method: 'DELETE' }, t);
};
const drawNotify = () => {
  $('notifyChips').innerHTML = NOTIFY.map(([k, l]) => `<button class="chip" type="button" data-n="${k}" aria-pressed="${!!profile.notify[k]}">${l}</button>`).join('');
  const on = !!sess && !!localPushSub && Notification.permission === 'granted';
  $('pushOn').hidden = on; $('pushOff').hidden = !on;
  $('pushMsg').textContent = !canPush ? 'Este navegador no permite avisos. En iPhone: agregá el panel a la pantalla de inicio.'
    : !sess ? 'Entrá con tu cuenta para activar avisos.'
    : on ? 'Activos en este dispositivo.'
    : 'Se revisa cada 3 h. Elegí de qué enterarte.';
  $('pushOn').disabled = !canPush || !sess;
  if (pushReady !== on) { pushReady = on; drawFollowedStores(); drawWishlist(); }
};
$('notifyChips').onclick = e => {
  const k = e.target.closest('[data-n]')?.dataset.n;
  if (!k) return;
  profile.notify[k] = !profile.notify[k];
  saveProfile(); drawNotify();
};
$('pushOn').onclick = async () => {
  try {
    if (!sess) return toast('Iniciá sesión primero');
    if (await Notification.requestPermission() !== 'granted') return toast('Permiso de avisos denegado');
    const reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) });
    await savePushRecord(sub);
    localPushSub = sub;
    if (profile.push?.endpoint) { delete profile.push; await saveProfile(); }
    drawNotify(); toast('Avisos activados en este dispositivo');
  } catch (e) { toast('No se pudo activar: ' + authErrorMessage(e)); }
};
$('pushOff').onclick = async () => {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await removePushRecord(sub.endpoint);
      await sub.unsubscribe();
    }
    localPushSub = null;
    drawNotify(); toast('Avisos desactivados en este dispositivo');
  } catch (e) { toast('No se pudieron desactivar: ' + String(e?.message || e)); }
};
if (canPush) {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    localPushSub = await reg?.pushManager.getSubscription() || null;
    if (sess && localPushSub) await savePushRecord(localPushSub);
    if (sess && profile.push?.endpoint) {
      await savePushRecord(profile.push);
      delete profile.push;
      await saveProfile();
    }
  } catch (e) { console.warn('push sync', e?.message || e); }
  drawNotify();
} else {
  $('notifyChips').innerHTML = '';
  $('pushOn').disabled = true;
  $('pushMsg').textContent = 'Este navegador no permite avisos. En iPhone: agregá el panel a la pantalla de inicio.';
}

