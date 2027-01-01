// Escáner de código de barras compartido por Mbovypa y Compra.
// Lee con la cámara (BarcodeDetector del navegador; si no está, la librería barcode-detector con
// zxing-wasm, servida desde vendor/) y busca el producto en la función "barcode" (Rebuscate y,
// si no está, Open Food Facts). Uso: yxScan.open({ accent, offerAction, mainAction }).
(() => {
  const BASE = new URL('.', document.currentScript?.src || location.href).href;
  const API = 'https://uxhftljmnljmtyynzyie.supabase.co/functions/v1/barcode?code=';
  const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
  const css = `
.yxs{width:min(460px,calc(100vw - 20px));max-width:none;max-height:calc(100dvh - 20px);padding:0;border:0;border-radius:22px;background:var(--yxs-bg);color:var(--yxs-tx);box-shadow:0 24px 70px rgb(0 0 0/.4);overflow:auto;font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;--yxs-bg:#1b1d22;--yxs-s:#272a30;--yxs-tx:#e6e6ec;--yxs-mut:#a9acb7;--yxs-line:#3a3d45;--yxs-warn:#ffb4ab;--yxs-warn-c:#5c1a14}
@media (prefers-color-scheme:light){:root:not([data-theme="dark"]) .yxs{--yxs-bg:#fff;--yxs-s:#f0eff4;--yxs-tx:#1b1b21;--yxs-mut:#5c5b66;--yxs-line:#d6d4de;--yxs-warn:#8c1d18;--yxs-warn-c:#ffdad6}}
:root[data-theme="light"] .yxs{--yxs-bg:#fff;--yxs-s:#f0eff4;--yxs-tx:#1b1b21;--yxs-mut:#5c5b66;--yxs-line:#d6d4de;--yxs-warn:#8c1d18;--yxs-warn-c:#ffdad6}
.yxs::backdrop{background:rgb(10 10 16/.6);backdrop-filter:blur(3px)}
.yxs[open]{animation:yxs-in .26s cubic-bezier(.05,.7,.1,1)}
@keyframes yxs-in{from{opacity:0;transform:translateY(12px) scale(.98)}}
.yxs-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:16px 16px 8px 20px}
.yxs-head h2{margin:0;font-size:19px;font-weight:800;letter-spacing:-.02em}
.yxs-x{display:grid;width:44px;height:44px;place-items:center;border:0;border-radius:12px;background:transparent;color:var(--yxs-mut);cursor:pointer}
.yxs-x:hover{background:var(--yxs-s);color:var(--yxs-tx)}
.yxs svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.yxs-body{display:grid;gap:12px;padding:4px 16px 18px}
.yxs-stage{position:relative;overflow:hidden;aspect-ratio:4/3;border-radius:16px;background:#000}
.yxs-stage video{width:100%;height:100%;object-fit:cover;display:block}
.yxs-frame{position:absolute;inset:28% 10%;border:2px solid rgb(255 255 255/.9);border-radius:12px;box-shadow:0 0 0 999px rgb(0 0 0/.35)}
.yxs-frame::after{content:"";position:absolute;left:6%;right:6%;top:50%;height:2px;background:var(--yxs-ac);box-shadow:0 0 12px var(--yxs-ac);animation:yxs-scan 1.6s ease-in-out infinite alternate}
@keyframes yxs-scan{from{transform:translateY(-34px)}to{transform:translateY(34px)}}
.yxs-stage.hit .yxs-frame{border-color:var(--yxs-ac);transition:border-color .15s}
.yxs-status{position:absolute;left:12px;right:12px;bottom:10px;margin:0;padding:6px 10px;border-radius:10px;background:rgb(0 0 0/.55);color:#fff;font-size:13px;text-align:center}
.yxs-manual{display:flex;gap:8px}
.yxs-manual input{flex:1;min-width:0;min-height:46px;padding:0 14px;border:1px solid var(--yxs-line);border-radius:12px;background:transparent;color:var(--yxs-tx);font:500 16px system-ui;letter-spacing:.04em}
.yxs-manual input:focus{outline:2px solid var(--yxs-ac);outline-offset:1px;border-color:transparent}
.yxs-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:46px;padding:0 16px;border:0;border-radius:999px;background:var(--yxs-s);color:var(--yxs-tx);font:700 14px system-ui;cursor:pointer;text-decoration:none;white-space:nowrap}
.yxs-btn.main{background:var(--yxs-ac);color:var(--yxs-ac-tx)}
.yxs-btn:active{transform:scale(.98)}
.yxs-btn:disabled{opacity:.55;cursor:default}
.yxs-prod{display:grid;grid-template-columns:72px 1fr;gap:12px;align-items:center}
.yxs-prod img,.yxs-ph{width:72px;height:72px;border-radius:14px;object-fit:contain;background:#fff}
.yxs-ph{display:grid;place-items:center;background:var(--yxs-s);color:var(--yxs-mut);font-size:12px}
.yxs-prod b{display:block;font-size:16px;line-height:1.25}
.yxs-prod small{display:block;margin-top:3px;color:var(--yxs-mut);font-size:13px}
.yxs-warn{margin:0;padding:10px 12px;border-radius:12px;background:var(--yxs-warn-c);color:var(--yxs-warn);font-size:13px;font-weight:600}
.yxs-offers{display:grid;gap:6px;margin:0;padding:0;list-style:none}
.yxs-offers li{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:8px;min-height:48px;padding:4px 4px 4px 12px;border:1px solid var(--yxs-line);border-radius:12px}
.yxs-offers li:first-child{border-color:var(--yxs-ac)}
.yxs-offers a{min-width:0;color:inherit;text-decoration:none}
.yxs-offers a b{display:block;font-size:14px}
.yxs-offers a small{color:var(--yxs-mut);font-size:12px}
.yxs-offers strong{font-size:15px;white-space:nowrap}
.yxs-offers .yxs-btn{min-height:38px;padding:0 12px;font-size:13px}
.yxs-row{display:flex;flex-wrap:wrap;gap:8px}
.yxs-row .yxs-btn{flex:1}
.yxs-src{margin:0;color:var(--yxs-mut);font-size:12px}
.yxs-src a{color:inherit}
.yxs-spin{width:26px;height:26px;margin:18px auto;border:3px solid var(--yxs-s);border-top-color:var(--yxs-ac);border-radius:50%;animation:yxs-spin .8s linear infinite}
@keyframes yxs-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.yxs[open],.yxs-frame::after,.yxs-spin{animation:none}}`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const money = n => '₲ ' + Math.round(n).toLocaleString('es-PY');
  const ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  const validCode = code => {
    if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
    const d = code.split('').map(Number), check = d.pop();
    return (10 - d.reverse().reduce((s, n, i) => s + n * (i % 2 ? 1 : 3), 0) % 10) % 10 === check;
  };
  const loadScript = src => new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.head.append(s); });
  let detectorPromise = null;
  const getDetector = () => detectorPromise ||= (async () => {
    if ('BarcodeDetector' in window) {
      try {
        const supported = await window.BarcodeDetector.getSupportedFormats();
        const formats = FORMATS.filter(f => supported.includes(f));
        if (formats.length) return new window.BarcodeDetector({ formats });
      } catch { /* sin soporte real: se usa la librería */ }
    }
    await loadScript(BASE + 'vendor/barcode/barcode-detector.js');
    const lib = window.BarcodeDetectionAPI;
    lib.prepareZXingModule({ overrides: { locateFile: (path, prefix) => path.endsWith('.wasm') ? BASE + 'vendor/barcode/' + path : prefix + path } });
    return new lib.BarcodeDetector({ formats: FORMATS });
  })();

  let dialog, stream, timer, opts = {};
  const $ = sel => dialog.querySelector(sel);
  const stop = () => { clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); stream = null; };
  const close = () => { stop(); dialog?.close(); };
  const status = text => { const el = $('.yxs-status'); if (el) el.textContent = text; };

  const build = () => {
    if (!document.getElementById('yxs-css')) { const s = document.createElement('style'); s.id = 'yxs-css'; s.textContent = css; document.head.append(s); }
    dialog = document.createElement('dialog');
    dialog.className = 'yxs';
    dialog.setAttribute('aria-labelledby', 'yxsTitle');
    dialog.innerHTML = `<div class="yxs-head"><h2 id="yxsTitle">Escanear código</h2><button class="yxs-x" type="button" data-close aria-label="Cerrar">${ICON_X}</button></div><div class="yxs-body"></div>`;
    dialog.addEventListener('click', e => { if (e.target === dialog || e.target.closest('[data-close]')) close(); });
    dialog.addEventListener('close', stop);
    document.body.append(dialog);
  };

  const scanView = () => {
    $('.yxs-body').innerHTML = `
      <div class="yxs-stage"><video playsinline muted></video><div class="yxs-frame" aria-hidden="true"></div><p class="yxs-status" role="status">Abriendo la cámara…</p></div>
      <form class="yxs-manual"><input name="code" inputmode="numeric" autocomplete="off" placeholder="O escribí el número" aria-label="Número del código de barras"><button class="yxs-btn" type="submit">Buscar</button></form>
      <label class="yxs-btn" style="justify-self:start">Usar una foto<input type="file" accept="image/*" capture="environment" hidden></label>`;
    $('.yxs-manual').onsubmit = e => {
      e.preventDefault();
      const code = e.target.code.value.replace(/\D/g, '');
      if (!validCode(code)) { status('Ese número no es un código válido (8 o 13 dígitos).'); e.target.code.focus(); return; }
      lookup(code);
    };
    $('input[type=file]').onchange = async e => {
      const file = e.target.files?.[0]; if (!file) return;
      status('Leyendo la foto…');
      try {
        const detector = await getDetector();
        const found = (await detector.detect(await createImageBitmap(file))).map(b => b.rawValue).find(validCode);
        found ? lookup(found) : status('No se encontró un código en la foto. Probá más cerca y con luz.');
      } catch { status('No se pudo leer la foto.'); }
    };
    startCamera();
  };

  const startCamera = async () => {
    const video = $('video');
    if (!navigator.mediaDevices?.getUserMedia) { status('Este navegador no permite usar la cámara. Escribí el número o usá una foto.'); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (!dialog.open) return stop();
      video.srcObject = stream; await video.play();
      status('Apuntá al código de barras');
      const detector = await getDetector();
      let last = '', hits = 0;
      const tick = async () => {
        if (!stream) return;
        try {
          const code = (await detector.detect(video)).map(b => b.rawValue).find(validCode) || '';
          // Dos lecturas iguales seguidas: evita códigos mal leídos.
          hits = code && code === last ? hits + 1 : code ? 1 : 0; last = code;
          if (hits >= 2) { $('.yxs-stage').classList.add('hit'); navigator.vibrate?.(60); return lookup(code); }
        } catch { /* cuadro sin datos todavía */ }
        timer = setTimeout(tick, 180);
      };
      tick();
    } catch (err) {
      status(/NotAllowed|Permission/i.test(err?.name || err) ? 'Sin permiso para la cámara. Escribí el número o usá una foto.' : 'No se pudo abrir la cámara. Escribí el número o usá una foto.');
    }
  };

  const lookup = async code => {
    stop();
    $('.yxs-body').innerHTML = `<div class="yxs-spin" aria-hidden="true"></div><p class="yxs-src" role="status" style="text-align:center">Buscando ${esc(code)}…</p>`;
    try {
      const r = await fetch(API + code, { signal: AbortSignal.timeout(20000) });
      const product = await r.json();
      if (!r.ok) throw new Error(product?.error || r.status);
      remember(product);
      resultView(product);
    } catch (err) {
      $('.yxs-body').innerHTML = `<p class="yxs-warn">${navigator.onLine ? 'No se pudo buscar el código. Probá de nuevo.' : 'Sin conexión: para buscar el producto hace falta internet.'}</p><div class="yxs-row"><button class="yxs-btn main" type="button" data-retry>Reintentar</button><button class="yxs-btn" type="button" data-again>Escanear otro</button></div>`;
      $('[data-retry]').onclick = () => lookup(code);
      $('[data-again]').onclick = scanView;
    }
  };

  // Lo último escaneado queda en este navegador (sirve aunque después falte conexión).
  const remember = p => { if (!p?.name) return; try { const m = JSON.parse(localStorage.getItem('yx.scan') || '{}'); m[p.code] = { name: p.name, at: Date.now() }; localStorage.setItem('yx.scan', JSON.stringify(m)); } catch {} };

  const resultView = p => {
    const offers = p.offers || [];
    const offerAction = opts.offerAction, mainAction = opts.mainAction;
    if (p.notFound || !p.name) {
      $('.yxs-body').innerHTML = `<p class="yxs-warn">No encontramos el código ${esc(p.code)} en Rebuscate ni en Open Food Facts.</p>
        <div class="yxs-row">${mainAction ? `<button class="yxs-btn main" type="button" data-main>${esc(mainAction.labelEmpty || 'Seguir sin nombre')}</button>` : ''}<button class="yxs-btn" type="button" data-again>Escanear otro</button></div>`;
    } else {
      const summary = offers.length ? `${offers.length} ${offers.length === 1 ? 'tienda' : 'tiendas'} · desde ${money(p.low)}` : 'Sin precios en tiendas';
      $('.yxs-body').innerHTML = `
        <div class="yxs-prod">${p.image ? `<img src="${esc(p.image)}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'yxs-ph',textContent:'Sin foto'}))">` : '<span class="yxs-ph">Sin foto</span>'}<div><b>${esc(p.name)}</b><small>${esc(summary)}</small></div></div>
        ${p.doubtful ? '<p class="yxs-warn">Aparece en una sola tienda: revisá que sea el producto correcto.</p>' : ''}
        ${offers.length ? `<ul class="yxs-offers">${offers.slice(0, 12).map((o, i) => `<li><a href="${esc(o.url)}" target="_blank" rel="noopener"><b>${esc(o.shop)}</b><small>${i === 0 ? 'Más barato' : 'Ver en la tienda ↗'}</small></a><strong>${money(o.price)}</strong>${offerAction ? `<button class="yxs-btn${i === 0 ? ' main' : ''}" type="button" data-offer="${i}">${esc(offerAction.label)}</button>` : ''}</li>`).join('')}</ul>` : ''}
        <div class="yxs-row">${mainAction ? `<button class="yxs-btn${offers.length && offerAction ? '' : ' main'}" type="button" data-main>${esc(mainAction.label)}</button>` : ''}<button class="yxs-btn" type="button" data-again>Escanear otro</button></div>
        <p class="yxs-src">Código ${esc(p.code)} · datos de <a href="${esc(p.url)}" target="_blank" rel="noopener">${p.source === 'rebuscate' ? 'Rebuscate' : 'Open Food Facts'}</a></p>`;
    }
    dialog.querySelectorAll('[data-offer]').forEach(b => b.onclick = () => { close(); offerAction.run(p, offers[Number(b.dataset.offer)]); });
    $('[data-main]') && ($('[data-main]').onclick = () => { close(); mainAction.run(p); });
    $('[data-again]').onclick = scanView;
    dialog.querySelector('[data-offer], [data-main]')?.focus();
  };

  window.yxScan = {
    supported: () => !!navigator.mediaDevices?.getUserMedia || 'BarcodeDetector' in window,
    open(options = {}) {
      opts = options;
      if (!dialog) build();
      dialog.style.setProperty('--yxs-ac', options.accent || '#a8c7fa');
      dialog.style.setProperty('--yxs-ac-tx', options.accentText || '#062e6f');
      dialog.showModal();
      scanView();
      getDetector().catch(() => {});
    },
    lookup(code) { if (!dialog) build(); dialog.showModal(); lookup(code); },
  };
})();
