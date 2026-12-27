import test from 'node:test';
import assert from 'node:assert/strict';
import { listaTexto } from '../supabase/functions/lista/lista-texto.mjs';

test('cada producto trae precio, tienda, enlace, ofertas y búsqueda', () => {
  const t = listaTexto([{ name: 'Cafetera\n# X', query: 'cafetera ñandú', shop: 'Nissei', price: 389000, lowest: 365000, url: 'https://n.py/a', checkedAt: '2026-12-27T12:00:00Z', offers: [{ shop: 'Tupi', name: 'Otra', price: 400000, url: 'https://t.py/b' }] }]);
  for (const x of ['## 1. Cafetera # X', '₲ 389.000 en Nissei', '27 de diciembre de 2026', '₲ 365.000', 'https://n.py/a', 'También en Tupi: ₲ 400.000', '/p/cafetera-nandu', '1 producto,']) assert.ok(t.includes(x), x);
});
test('lista vacía, datos faltantes y enlaces raros no rompen', () => {
  assert.match(listaTexto([]), /La lista está vacía/);
  const t = listaTexto([{ name: 'A', shop: 'B', price: null, url: 'javascript:alert(1)', missing: true }]);
  assert.match(t, /sin precio en B.*agotado/);
  assert.ok(!t.includes('javascript'));
});
