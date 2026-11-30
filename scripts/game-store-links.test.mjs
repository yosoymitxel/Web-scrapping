import test from 'node:test';
import assert from 'node:assert/strict';
import { gameStoreLinks } from './game-store-links.mjs';

test('builds official Steam, Epic and Nuuvem Paraguay links for a Steam game', () => {
  const links = gameStoreLinks({ id: 1091500, name: 'Cyberpunk 2077' });

  assert.deepEqual(links.map(link => link.name), [
    'Steam',
    'Epic Games Store (buscar)',
    'Nuuvem Paraguay (buscar)',
  ]);
  assert.equal(links[0].url, 'https://store.steampowered.com/app/1091500/');
  assert.equal(links[1].url, 'https://store.epicgames.com/es-ES/browse?keywords=Cyberpunk%202077');
  assert.equal(links[2].url, 'https://www.nuuvem.com/py-es/catalog/search/cyberpunk-2077');
});

test('normalizes accents and punctuation in Nuuvem catalog searches', () => {
  const links = gameStoreLinks({ id: 1, name: 'La acción: 2' });
  assert.equal(links[2].url, 'https://www.nuuvem.com/py-es/catalog/search/la-accion-2');
});

test('does not create store links without a valid Steam app id and game title', () => {
  assert.deepEqual(gameStoreLinks({ id: 0, name: 'Game' }), []);
  assert.deepEqual(gameStoreLinks({ id: 1, name: '   ' }), []);
  assert.deepEqual(gameStoreLinks(null), []);
});
