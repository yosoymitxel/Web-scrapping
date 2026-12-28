import test from 'node:test';
import assert from 'node:assert/strict';
import { gameHash, parseGameHash } from './game-links.mjs';

test('el enlace de un juego vuelve a su número de Steam', () => {
  assert.equal(gameHash('juego', 'Hades II', 1145350), '#juego/hades-ii-1145350');
  assert.deepEqual(parseGameHash('#juego/hades-ii-1145350'), { kind: 'juego', key: 'hades-ii-1145350', id: 1145350, words: 'hades ii' });
  assert.equal(parseGameHash(gameHash('juego', 'Cyberpunk 2077', 1091500)).id, 1091500);
  assert.equal(parseGameHash(gameHash('juego', '原神', 7)).id, 7);
});
test('gratis y bundles usan su nombre', () => {
  assert.deepEqual(parseGameHash(gameHash('gratis', 'Bunnyhop Epic')), { kind: 'gratis', key: 'bunnyhop-epic' });
});
test('lo que no es un enlace de juego se ignora', () => {
  for (const h of ['', '#juegos', '#juego/', '#juego/hades', '#juego/<b>-1', '#otro/x-1', '#juego/x-0', null]) assert.equal(parseGameHash(h), null);
});
