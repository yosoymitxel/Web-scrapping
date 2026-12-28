import { slug } from './game-store-links.mjs?v=20261228-2';

// Enlaces cortos a la ficha de un juego dentro del panel: #juego/hades-ii-1145350, #gratis/bunnyhop-epic, #bundle/winter-indie-horrors
export const gameHash = (kind, name, id = '') => `#${kind}/${[slug(name), id].filter(Boolean).join('-') || 'x'}`;

export const parseGameHash = hash => {
  const [, kind, key] = String(hash || '').match(/^#(juego|gratis|bundle)\/([a-z0-9-]{1,160})$/) || [];
  if (!kind) return null;
  if (kind !== 'juego') return { kind, key };
  const [, words = '', id] = key.match(/^(?:(.+)-)?([1-9]\d{0,8})$/) || [];
  return id ? { kind, key, id: Number(id), words: words.replace(/-/g, ' ') } : null;
};
