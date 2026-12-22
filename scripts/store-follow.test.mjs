import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cardDealsForShop,
  isMyBank,
  mergeNotifyResults,
  matchesFollowedKeyword,
  isDirectDiscount,
  isFollowExpired,
  matchesFollowedStore,
  storePromotionFingerprint,
  updateFollowedStore,
} from '../supabase/functions/notify/store-follow.mjs';

test('encuentra el nombre completo aunque el título agregue texto o cambie los espacios', () => {
  assert.equal(matchesFollowedStore({ title: 'Nissei - promoción especial con tarjetas' }, 'Nissei'), true);
  assert.equal(matchesFollowedStore({ title: 'Descuento exclusivo en CELL SHOP Paraguay' }, 'Cellshop'), true);
  assert.equal(matchesFollowedStore({ title: 'Beneficio exclusivo de Cellshop Paraguay' }, 'Cell Shop'), true);
  assert.equal(matchesFollowedStore({ title: 'Promo Banco Atlas en Shopping del Sol' }, 'Nissei'), false);
});

test('no confunde Cell Shop con otros comercios que comparten solo Cell o Shop', () => {
  const unrelated = [
    'Atlantico Shop',
    'CYCLES SHOP S.A',
    'Alemania Cell',
    'Teko Baby Shop & Juguetería',
    'Master Shop',
    'Carni Shop (Filas) - Miércoles de Supermercados',
    'Estilo Sport Shop',
    'Hoc Cell',
    'Beef Shop - Miércoles de Supermercados',
    'Vane Shop',
    'Sport Shop',
    'Shop Center La Economía',
  ];

  for (const title of unrelated) {
    assert.equal(matchesFollowedStore({ title }, 'Cell Shop'), false, title);
  }

  assert.equal(matchesFollowedStore({ title: 'Descuento para Cellshop Paraguay' }, 'Cell Shop'), true);
  assert.equal(matchesFollowedStore({ title: 'Descuento para Anissei Shop' }, 'Nissei'), false);
  assert.equal(matchesFollowedStore({ title: 'Atlantico Shop' }, 'Shop'), false);
});

test('solo considera descuento directo y excluye cuotas y cashback', () => {
  assert.equal(isDirectDiscount({ discount_percent: 20 }), true);
  assert.equal(isDirectDiscount({ discount_percent: '15' }), true);
  assert.equal(isDirectDiscount({ discount_percent: 0, installments: 12 }), false);
  assert.equal(isDirectDiscount({ discount_percent: null, cashback: 20 }), false);
});

test('guarda solo las promociones del comercio seguido y detecta solo promociones nuevas', () => {
  const promotions = [
    { id: 'cellshop', title: 'Descuento exclusivo en CELL SHOP Paraguay', discount_percent: 20, bankShort: 'Atlas', cards: ['Visa'], href: 'https://example.com/bases' },
    { id: 'atlantico', title: 'Atlantico Shop', discount_percent: 10, bankShort: 'BASA' },
    { id: 'hoc', title: 'Hoc Cell', discount_percent: 10, bankShort: 'Continental' },
    { id: 'cycles', title: 'CYCLES SHOP S.A', discount_percent: 20, bankShort: 'BASA' },
    { id: 'installments', title: 'CELL SHOP', discount_percent: 0, installments: 12, bankShort: 'Atlas' },
    { id: 'cashback', title: 'CELL SHOP', discount_percent: null, cashback: 20, bankShort: 'Atlas' },
  ];
  const date = new Date('2026-11-20T15:00:00.000Z');
  const first = updateFollowedStore({ name: 'Cell Shop', notified: [] }, promotions, date);
  assert.deepEqual(first.follow.latestDeals.map(deal => deal.title), ['Descuento exclusivo en CELL SHOP Paraguay']);
  assert.equal(first.follow.latestDeals[0].discountPercent, 20);
  assert.equal(first.newPromotions.length, 1);
  assert.equal(first.follow.lastCheckedAt, date.toISOString());

  const second = updateFollowedStore(first.follow, promotions, new Date('2026-11-20T18:00:00.000Z'));
  assert.equal(second.follow.latestDeals.length, 1);
  assert.equal(second.newPromotions.length, 0);
});

test('avisa de nuevo cuando cambia el porcentaje y no duplica el mismo beneficio', () => {
  const original = { id: 'promo', title: 'Nissei', discount_percent: 10, bankShort: 'Atlas' };
  const changed = { ...original, discount_percent: 20 };
  const first = updateFollowedStore({ name: 'Nissei', notified: [] }, [original], new Date('2026-11-20T00:00:00Z'));
  const second = updateFollowedStore(first.follow, [changed], new Date('2026-11-20T03:00:00Z'));
  assert.equal(second.newPromotions.length, 1);
  assert.notEqual(storePromotionFingerprint(original), storePromotionFingerprint(changed));
});

test('el seguimiento vencido no produce alertas ni descuentos activos', () => {
  const expired = { name: 'Nissei', expiresAt: '2026-11-19T00:00:00.000Z', notified: [] };
  const result = updateFollowedStore(expired, [{ title: 'Nissei', discount_percent: 30 }], new Date('2026-11-20T00:00:00Z'));
  assert.equal(result.expired, true);
  assert.equal(result.follow.latestDeals.length, 0);
  assert.equal(result.newPromotions.length, 0);
});

test('seguir palabra clave: palabras enteras en título, categoría o descripción; descuentos y cuotas', () => {
  assert.equal(matchesFollowedKeyword({ title: 'Netflix', category: 'Streaming y suscripciones' }, 'streaming'), true);
  assert.equal(matchesFollowedKeyword({ title: 'Spotify Premium', desc: 'Pagá tu streaming con Visa' }, 'Streaming'), true);
  assert.equal(matchesFollowedKeyword({ title: 'Streamingtv Store' }, 'streaming'), false);
  const follow = { name: 'streaming', kind: 'keyword' };
  const r = updateFollowedStore(follow, [{ id: 1, title: 'Netflix', category: 'Streaming', installments: 3 }, { id: 2, title: 'Nissei', discount_percent: 20 }]);
  assert.equal(r.newPromotions.length, 1);
  assert.equal(r.newPromotions[0].title, 'Netflix');
});

test('un local seguido vence a la hora exacta de su fecha; sin fecha no vence', () => {
  const follow = { name: 'Nissei', expiresAt: '2026-12-20T18:55:19.363Z' };
  assert.equal(isFollowExpired(follow, new Date('2026-12-20T18:55:19.362Z')), false);
  assert.equal(isFollowExpired(follow, new Date('2026-12-20T18:55:19.363Z')), true);
  assert.equal(isFollowExpired({ name: 'Nissei', expiresAt: null }), false);
});

const naranja = [
  { id: 'itau', title: 'Tienda Naranja', discount_percent: 25, bankShort: 'Itaú' },
  { id: 'gnb', title: 'Tienda Naranja', discount_percent: 10, bankShort: 'GNB' },
];

test('avisa solo de los bancos marcados y deja las de otros bancos al final, sin darlas por vistas', () => {
  const first = updateFollowedStore({ name: 'Tienda Naranja' }, naranja, new Date(), ['BASA', 'GNB']);
  assert.deepEqual(first.newPromotions.map(p => p.bankShort), ['GNB']);
  assert.deepEqual(first.follow.latestDeals.map(p => p.bankShort), ['GNB', 'Itaú']);
  assert.equal(updateFollowedStore(first.follow, naranja, new Date(), ['GNB']).newPromotions.length, 0);
  // Marca Itaú después: recién ahí avisa.
  assert.deepEqual(updateFollowedStore(first.follow, naranja, new Date(), ['GNB', 'Itau']).newPromotions.map(p => p.bankShort), ['Itaú']);
});

test('sin bancos marcados valen todos', () => {
  assert.equal(isMyBank('Itaú', []), true);
  assert.equal(isMyBank('Itaú', undefined), true);
  assert.equal(updateFollowedStore({ name: 'Tienda Naranja' }, naranja).newPromotions.length, 2);
});

test('la mejor promo de mis bancos va antes que una mayor de otro banco', () => {
  assert.deepEqual(cardDealsForShop(naranja, 'Tienda Naranja', ['GNB']).map(p => p.bankShort), ['GNB', 'Itaú']);
  assert.deepEqual(cardDealsForShop(naranja, 'Tienda Naranja').map(p => p.bankShort), ['Itaú', 'GNB']);
});

test('guardar el resultado del aviso no pisa ajustes ni locales cambiados mientras tanto', () => {
  const current = { cards: ['GNB'], notify: { stores: false }, push: { endpoint: 'x' }, notified: ['a'],
    followedStores: [{ id: '2', name: 'Nuevo' }, { id: '1', name: 'Nissei', expiresAt: null }] };
  const results = { cards: [], notify: { stores: true }, notified: ['a', 'b'],
    followedStores: [{ id: '1', name: 'Nissei', expiresAt: '2026-01-01', lastCheckedAt: 't', latestDeals: [1], notified: ['n'] }, { id: '3', name: 'Quitado' }] };
  assert.deepEqual(mergeNotifyResults(current, results), { cards: ['GNB'], notify: { stores: false }, notified: ['a', 'b'],
    followedStores: [{ id: '2', name: 'Nuevo' }, { id: '1', name: 'Nissei', expiresAt: null, lastCheckedAt: 't', latestDeals: [1], notified: ['n'] }] });
});
