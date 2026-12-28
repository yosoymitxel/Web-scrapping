import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTerms } from './product-filters.mjs';
import { filterGames, gamePrice, isGameLow } from './game-filters.mjs';

const games = [
  { id: 1, name: 'Elden Ring', usd: 60, off: 0, best: { usd: 40 }, low: { usd: 30 } },
  { id: 2, name: 'Pokémon Azul', usd: 5, off: 50, low: { usd: 5 } },
  { id: 3, name: 'Hades II', usd: 20, off: 75, low: { usd: 15 } },
  { id: 4, name: 'Sin fecha', usd: null, off: 0 },
  { id: 5, name: 'Dota 2', usd: null, off: 0, free: true },
];
const ids = options => filterGames(games, options).map(g => g.id);

test('usa el precio más barato entre Steam y la otra tienda', () => {
  assert.deepEqual(games.map(gamePrice), [40, 5, 20, null, 0]);
});
test('sin filtros ordena por descuento y deja los sin precio al final', () => {
  assert.deepEqual(ids(), [3, 2, 5, 1, 4]);
  assert.deepEqual(ids({ sort: 'inventado' }), ids());
});
test('ordena por precio y por nombre sin tocar la lista original', () => {
  assert.deepEqual(ids({ sort: 'precio' }), [5, 2, 3, 1, 4]);
  assert.deepEqual(ids({ sort: 'nombre' }), [5, 1, 3, 2, 4]);
  assert.equal(games[0].id, 1);
});
test('oferta incluye la tienda más barata; el mínimo no cuenta los gratis', () => {
  assert.deepEqual(ids({ sale: true }), [3, 2, 1]);
  assert.deepEqual(ids({ low: true }), [2]);
  assert.equal(isGameLow(games[4]), false);
});
test('precio máximo deja afuera los que no tienen precio', () => {
  assert.deepEqual(ids({ max: 20 }), [3, 2, 5]);
});
test('busca sin tildes, con varias palabras y combinando filtros', () => {
  assert.deepEqual(ids({ terms: parseTerms('pokemon azul') }), [2]);
  assert.deepEqual(ids({ terms: parseTerms('elden'), max: 10 }), []);
});
