import test from 'node:test';
import assert from 'node:assert/strict';
import { CAPS, withCap } from '../supabase/functions/products/shop-cap.mjs';

test('una tienda colgada no frena a las demás', async () => {
  const start = Date.now();
  const res = await Promise.allSettled([
    withCap('Colgada', () => new Promise(() => {}), 50),
    withCap('Rápida', async () => ['taladro'], 50),
    withCap('Caída', async () => { throw new Error('403'); }, 50),
  ]);
  assert.ok(Date.now() - start < 1000);
  assert.equal(res[0].reason.message, 'sin respuesta en 0.05 s');
  assert.deepEqual(res[1].value, ['taladro']);
  assert.equal(res[2].reason.message, '403');
});

test('el tope de Contimarket entra en los 15 s de la revisión de precios', () => {
  assert.ok(CAPS.Contimarket <= 12000);
});
