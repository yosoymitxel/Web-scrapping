import { matchesTerms } from './product-filters.mjs?v=20261130-1';

// Lo que se paga de verdad: Steam o la tienda más barata.
export const gamePrice = g => g.free ? 0 : g.usd == null ? null : g.best && g.best.usd < g.usd ? g.best.usd : g.usd;
export const isGameSale = g => !!g.off || !!(g.best && g.best.usd < g.usd);
// `low` es el mínimo de CheapShark, con precios de EE. UU.; el de Steam es el de Paraguay, así que no es su mínimo histórico.
export const isGameLow = g => {
  const price = gamePrice(g);
  return !!price && g.low?.usd != null && price <= g.low.usd + 0.005;
};

const byPrice = (a, b) => (gamePrice(a) ?? 1e9) - (gamePrice(b) ?? 1e9);
export const GAME_SORTS = {
  '': (a, b) => b.off - a.off || byPrice(a, b),
  precio: byPrice,
  nombre: (a, b) => a.name.localeCompare(b.name, 'es'),
};

export const filterGames = (games, { terms = null, sale = false, low = false, max = 0, sort = '' } = {}) => games
  .filter(g => matchesTerms(g.name, terms) && (!sale || isGameSale(g)) && (!low || isGameLow(g))
    && (!max || (gamePrice(g) != null && gamePrice(g) <= max)))
  .sort(GAME_SORTS[sort] || GAME_SORTS['']);
