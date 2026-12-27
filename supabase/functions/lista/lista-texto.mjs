// Lista compartida en Markdown, para IA que no ejecutan JavaScript.
const gs = n => '₲ ' + Math.round(n).toLocaleString('es-PY');
const line = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const link = u => /^https?:\/\/\S+$/i.test(u || '') ? u : '';
const slug = s => line(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const day = iso => { const d = new Date(iso || ''); return Number.isNaN(+d) ? '' : d.toLocaleDateString('es-PY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Asuncion' }); };
const BUSCAR = 'https://precios.yosoymitxel.workers.dev/p/';

export const listaTexto = items => {
  const rows = items.map((p, i) => {
    const price = Number(p.price) || 0, low = Number(p.lowest) || 0, s = slug(p.query || p.name);
    return [
      `## ${i + 1}. ${line(p.name)}`,
      `- Precio: ${price ? gs(price) : 'sin precio'} en ${line(p.shop)}${day(p.checkedAt) ? `, revisado el ${day(p.checkedAt)}` : ''}${p.missing === true ? ' (no apareció en la última revisión: puede estar agotado)' : ''}`,
      low && low < price ? `- Precio más bajo visto: ${gs(low)}` : '',
      link(p.url) ? `- Enlace: ${p.url}` : '',
      ...(p.offers || []).filter(o => Number(o.price) > 0).map(o => `- También en ${line(o.shop)}: ${gs(Number(o.price))}, ${line(o.name)}${link(o.url) ? ` ${o.url}` : ''}`),
      s ? `- Buscar más opciones: ${BUSCAR}${s}` : '',
    ].filter(Boolean).join('\n');
  });
  const total = items.reduce((sum, p) => sum + (Number(p.price) || 0), 0);
  return `# Lista de compras

Productos que alguien en Paraguay quiere comprar, con el precio en guaraníes (₲) de la tienda donde lo sigue. ${items.length} ${items.length === 1 ? 'producto' : 'productos'}, ${gs(total)} en total.
«Buscar más opciones» abre los precios de más de 20 tiendas del país, de menor a mayor. Sirve para cualquier producto: ${BUSCAR}QUE-BUSCAR

${rows.join('\n\n') || 'La lista está vacía.'}
`;
};
