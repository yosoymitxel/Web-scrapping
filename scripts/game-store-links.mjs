export const slug = value => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

export const gameStoreLinks = game => {
  const name = String(game?.name || '').trim();
  const id = Number(game?.id);
  if (!name || !Number.isSafeInteger(id) || id <= 0) return [];

  const term = encodeURIComponent(name);
  const searchSlug = slug(name);

  return [
    { name: 'Steam', domain: 'store.steampowered.com', url: `https://store.steampowered.com/app/${id}/` },
    { name: 'Epic Games Store (buscar)', domain: 'store.epicgames.com', url: `https://store.epicgames.com/es-ES/browse?keywords=${term}` },
    { name: 'Nuuvem Paraguay (buscar)', domain: 'nuuvem.com', url: searchSlug
      ? `https://www.nuuvem.com/py-es/catalog/search/${searchSlug}`
      : 'https://www.nuuvem.com/py-es/catalog' },
  ];
};
