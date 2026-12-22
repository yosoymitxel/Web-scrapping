const normalize = value => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

// Términos que no identifican por sí solos a un comercio.
const GENERIC_STORE_WORDS = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'y', 'the',
  'shop', 'shops', 'shopping', 'center', 'centers',
  'store', 'stores', 'local', 'locales', 'tienda', 'tiendas',
  'sucursal', 'sucursales',
]);

export const isDirectDiscount = promotion => {
  const percent = Number(promotion?.discount_percent);
  return Number.isFinite(percent) && percent > 0;
};

export const matchesFollowedStore = (promotion, storeName) => {
  const title = normalize(promotion?.title);
  const store = normalize(storeName);
  if (!title || !store) return false;

  const storeWords = store.split(' ').filter(Boolean);
  if (!storeWords.some(word => word.length > 1 && !GENERIC_STORE_WORDS.has(word))) return false;

  // Exige el nombre completo. Permite "Cell Shop" = "Cellshop", pero no
  // acepta una coincidencia por "Cell" o "Shop" de manera aislada.
  const expected = storeWords.join('');
  const titleWords = title.split(' ');
  for (let start = 0; start < titleWords.length; start++) {
    let candidate = '';
    for (let end = start; end < titleWords.length; end++) {
      candidate += titleWords[end];
      if (candidate === expected) return true;
      if (candidate.length >= expected.length) break;
    }
  }
  return false;
};

// Seguir una palabra clave ("streaming", "farmacia"): todas sus palabras, enteras, en el título,
// la categoría o la descripción de la promo. Vale para descuentos y para cuotas.
export const matchesFollowedKeyword = (promotion, keyword) => {
  const words = normalize(keyword).split(' ').filter(word => word.length > 1);
  if (!words.length) return false;
  const text = ' ' + normalize([promotion?.title, promotion?.category, promotion?.desc, promotion?.description, promotion?.group].filter(Boolean).join(' ')) + ' ';
  return words.every(word => text.includes(' ' + word + ' '));
};
const hasBenefit = promotion => isDirectDiscount(promotion) || Number(promotion?.installments) > 0;

export const storePromotionFingerprint = promotion => {
  const identity = promotion?.id
    ? String(promotion.id)
    : [promotion?.title, promotion?.href, promotion?.bankShort].map(value => String(value || '')).join('|');
  return [identity, Number(promotion?.discount_percent) || 0, String(promotion?.bankShort || '')].join('|');
};

const snapshot = promotion => ({
  fingerprint: storePromotionFingerprint(promotion),
  title: String(promotion?.title || ''),
  discountPercent: Number(promotion?.discount_percent) || 0,
  installments: Number(promotion?.installments) || 0,
  bankShort: String(promotion?.bankShort || ''),
  cards: Array.isArray(promotion?.cards) ? promotion.cards.map(String).slice(0, 8) : [],
  when: String(promotion?.when || ''),
  days: Array.isArray(promotion?.days) ? promotion.days.map(String).slice(0, 7) : [],
  href: /^https:\/\//i.test(String(promotion?.href || '')) ? String(promotion.href) : '',
});

export const isFollowExpired = (follow, now = Date.now()) => !!follow?.expiresAt && Date.parse(follow.expiresAt) <= +now;

// Bancos marcados en el perfil. Sin ninguno marcado, todos cuentan como propios.
export const isMyBank = (bankShort, myBanks = []) => {
  const mine = (Array.isArray(myBanks) ? myBanks : []).map(normalize).filter(Boolean);
  return !mine.length || mine.includes(normalize(bankShort));
};
// Primero las promos de mis bancos, después el resto; cada grupo conserva su orden.
export const myBanksFirst = (deals, myBanks) => [
  ...deals.filter(d => isMyBank(d?.bankShort, myBanks)),
  ...deals.filter(d => !isMyBank(d?.bankShort, myBanks)),
];

export const updateFollowedStore = (follow, promotions, now = new Date(), myBanks = []) => {
  const date = now instanceof Date ? now : new Date(now);
  const expired = isFollowExpired(follow, date);
  const matches = expired || !Array.isArray(promotions)
    ? []
    : promotions.filter(promotion => follow?.kind === 'keyword'
      ? hasBenefit(promotion) && matchesFollowedKeyword(promotion, follow?.name)
      : isDirectDiscount(promotion) && matchesFollowedStore(promotion, follow?.name));
  const notified = new Set(Array.isArray(follow?.notified) ? follow.notified.map(String) : []);
  // Solo avisan las de mis bancos. Las demás no se dan por vistas: si después marca ese banco, avisan.
  const mine = matches.filter(promotion => isMyBank(promotion.bankShort, myBanks));
  const newPromotions = mine.filter(promotion => !notified.has(storePromotionFingerprint(promotion)));
  mine.forEach(promotion => notified.add(storePromotionFingerprint(promotion)));
  const next = {
    ...follow,
    lastCheckedAt: date.toISOString(),
    latestDeals: myBanksFirst(matches, myBanks).slice(0, 20).map(snapshot),
    notified: [...notified].slice(-500),
  };
  return { follow: next, newPromotions: newPromotions.map(snapshot), expired };
};

// Promos de tarjeta (descuento directo) del comercio donde está el producto; mis bancos primero y la mejor de cada grupo.
export const cardDealsForShop = (promotions, shop, myBanks = []) => !Array.isArray(promotions) ? [] : myBanksFirst(promotions
  .filter(p => isDirectDiscount(p) && matchesFollowedStore(p, shop))
  .sort((a, b) => Number(b.discount_percent) - Number(a.discount_percent)), myBanks)
  .slice(0, 3).map(snapshot);

// Al terminar la revisión el perfil pudo cambiar (dura ~1 minuto): sobre el perfil actual se pisan
// solo los campos propios del aviso, nunca los ajustes ni los locales agregados o quitados mientras tanto.
export const mergeNotifyResults = (current, results) => {
  const { push: _push, ...next } = current || {};
  const checked = new Map((results?.followedStores || []).filter(f => f?.id).map(f => [f.id, f]));
  if (Array.isArray(next.followedStores)) next.followedStores = next.followedStores.map(f => {
    const r = checked.get(f?.id);
    return r ? { ...f, lastCheckedAt: r.lastCheckedAt, latestDeals: r.latestDeals, notified: r.notified } : f;
  });
  next.notified = results?.notified || next.notified;
  return next;
};
