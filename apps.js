// Selector común de las 4 apps (Mbovypa, Compra, Hoy con Tarjeta, Cines). Cada sitio pone
// <button data-apps></button> donde quiera el botón y carga este script.
// Un solo archivo: los nombres, el orden y los colores son iguales en todas.
(() => {
  const BASE = 'https://yosoymitxel.github.io/';
  const APK = (repo, file) => 'https://github.com/yosoymitxel/' + repo + '/releases/latest/download/' + file + '.apk';
  const APPS = [
    { id: 'panel', name: 'Mbovypa', desc: 'Precios en tiendas, juegos y avisos', url: BASE + 'Web-scrapping/', path: '/Web-scrapping', color: '#4c8df6', apk: APK('Web-scrapping', 'panel') },
    { id: 'compra', name: 'Compra', desc: 'Lista y calculadora con descuentos', url: BASE + 'calculadora-para-descuentos/', path: '/calculadora-para-descuentos', color: '#2fa35a', apk: APK('calculadora-para-descuentos', 'compra') },
    { id: 'promos', name: 'Hoy con Tarjeta', desc: 'Descuentos con tarjeta por banco', url: BASE + 'promociones-tarjetas-bancos-paraguay-py/', path: '/promociones-tarjetas-bancos-paraguay-py', color: '#d99a1e', apk: APK('promociones-tarjetas-bancos-paraguay-py', 'promos') },
    { id: 'cines', name: 'Cines', desc: 'Cartelera, salas y horarios', url: BASE + 'cines.com.py/', path: '/cines.com.py', color: '#d0547e', apk: APK('cines.com.py', 'cines') },
  ];
  const here = APPS.find(a => location.pathname.startsWith(a.path))?.id || '';
  // Dentro de una app instalada (WebView) no se ofrece descargar APKs.
  const inApp = /; wv\)/.test(navigator.userAgent) || !!window.Capacitor;
  const css = `
.yx-apps-btn{display:inline-grid;place-items:center;width:44px;height:44px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 22%,transparent);background:transparent;color:inherit;cursor:pointer;flex:none}
.yx-apps-btn:hover{background:color-mix(in srgb,currentColor 8%,transparent)}
.yx-apps-btn svg{width:20px;height:20px}
.yx-apps-pop{position:fixed;z-index:1000;width:min(340px,calc(100vw - 24px));padding:6px;border-radius:16px;background:#1d2024;color:#e2e2e9;border:1px solid #44474e;box-shadow:0 16px 40px -12px rgb(0 0 0/.55);font:14px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;transform-origin:top right;animation:yx-in .22s cubic-bezier(.05,.7,.1,1)}
@media (prefers-color-scheme:light){.yx-apps-pop{background:#fff;color:#191c20;border-color:#c4c6d0}}
.yx-apps-row{display:flex;align-items:center;gap:4px;border-radius:10px}
.yx-apps-row[data-current]{background:color-mix(in srgb,var(--c) 16%,transparent)}
.yx-apps-pop a{color:inherit;text-decoration:none}
.yx-apps-go{flex:1;min-width:0;display:grid;grid-template-columns:12px 1fr;gap:2px 12px;align-items:center;padding:10px 12px;border-radius:10px}
.yx-apps-go:hover,.yx-apps-go:focus-visible,.yx-apps-apk:hover,.yx-apps-apk:focus-visible{background:color-mix(in srgb,currentColor 8%,transparent);outline:none}
.yx-apps-apk{flex:none;display:inline-flex;align-items:center;gap:5px;min-height:36px;margin-right:6px;padding:0 10px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 22%,transparent);font-size:12px;font-weight:600}
.yx-apps-apk svg{width:14px;height:14px}
.yx-apps-foot{margin:4px 6px 2px;padding:8px 6px 4px;border-top:1px solid color-mix(in srgb,currentColor 14%,transparent);font-size:12px;opacity:.7}
.yx-apps-go i{grid-row:span 2;width:12px;height:12px;border-radius:4px;background:var(--c)}
.yx-apps-pop b{font-weight:600}
.yx-apps-pop small{opacity:.7;font-size:12px}
@keyframes yx-in{from{opacity:0;transform:scale(.95) translateY(-4px)}}
@media (prefers-reduced-motion:reduce){.yx-apps-pop{animation:none}}`;
  const icon = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>';
  let pop = null;
  const close = () => { pop?.remove(); pop = null; document.querySelectorAll('[data-apps]').forEach(b => b.setAttribute('aria-expanded', 'false')); };
  const open = btn => {
    close();
    pop = document.createElement('nav');
    pop.className = 'yx-apps-pop'; pop.setAttribute('aria-label', 'Otras apps');
    const dl = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/></svg>';
    pop.innerHTML = APPS.map(a => `<div class="yx-apps-row" style="--c:${a.color}"${a.id === here ? ' data-current' : ''}><a class="yx-apps-go" href="${a.url}"${a.id === here ? ' aria-current="page"' : ''}><i></i><b>${a.name}</b><small>${a.desc}</small></a>` +
      (inApp ? '' : `<a class="yx-apps-apk" href="${a.apk}" download aria-label="Descargar ${a.name} para Android (APK)" title="App para Android">${dl}APK</a>`) + '</div>').join('') +
      (inApp ? '' : '<p class="yx-apps-foot">APK: app para Android. Si Android lo pide, permití instalar desde el navegador.</p>');
    document.body.append(pop);
    const r = btn.getBoundingClientRect(), w = pop.offsetWidth;
    pop.style.top = Math.min(r.bottom + 8, innerHeight - pop.offsetHeight - 8) + 'px';
    pop.style.left = Math.max(12, Math.min(r.right - w, innerWidth - w - 12)) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    pop.querySelector('.yx-apps-go:not([aria-current])')?.focus();
  };
  const init = () => {
    if (!document.getElementById('yx-apps-css')) { const s = document.createElement('style'); s.id = 'yx-apps-css'; s.textContent = css; document.head.append(s); }
    document.querySelectorAll('[data-apps]:not(.yx-apps-btn)').forEach(btn => {
      btn.classList.add('yx-apps-btn'); btn.type = 'button';
      btn.setAttribute('aria-label', 'Otras apps'); btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
      btn.title = 'Otras apps';
      if (!btn.innerHTML.trim()) btn.innerHTML = icon;
      btn.addEventListener('click', e => { e.stopPropagation(); pop ? close() : open(btn); });
    });
  };
  document.addEventListener('click', e => { if (pop && !pop.contains(e.target)) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pop) { close(); } });
  addEventListener('resize', close); addEventListener('scroll', close, { passive: true });
  // Enlaces entre apps con contexto (GET). Los usan los sitios para no repetir URLs.
  window.yxApps = {
    url: (id, params = {}, hash = '') => {
      const a = APPS.find(x => x.id === id); if (!a) return '#';
      const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
      return a.url + (q ? '?' + q : '') + (hash ? '#' + hash : '');
    },
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
