import test from 'node:test';
import assert from 'node:assert/strict';
import { classify } from './stores-health.mjs';

test('clasifica tiendas del chequeo diario', () => {
  assert.equal(classify([{ n: 0 }, { n: 4 }]).status, 'ok');
  assert.equal(classify([{ n: 0 }, { n: 0 }]).status, 'empty');
  assert.equal(classify([{ error: 'Tupi 403' }, { error: 'Tupi 403' }]).status, 'blocked');
  assert.equal(classify([{ error: 'Just a moment...' }, undefined]).status, 'blocked');
  assert.equal(classify([{ error: 'timeout' }, { error: 'timeout' }]).status, 'error');
});
