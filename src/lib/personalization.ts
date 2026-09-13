export const CLIENT_COLORS = [
  { id: 'violet', label: 'Фиолетовый', value: '#7967ad' },
  { id: 'blue', label: 'Синий', value: '#477fbd' },
  { id: 'cyan', label: 'Бирюзовый', value: '#358c9a' },
  { id: 'green', label: 'Зелёный', value: '#4b8a6a' },
  { id: 'olive', label: 'Оливковый', value: '#706d35' },
  { id: 'amber', label: 'Янтарный', value: '#a17b37' },
  { id: 'orange', label: 'Терракотовый', value: '#ae704f' },
  { id: 'rose', label: 'Розовый', value: '#a86578' },
  { id: 'neutral', label: 'Нейтральный', value: '#78818d' },
] as const;

export type ClientColorId = typeof CLIENT_COLORS[number]['id'];

export const normalizeClientColor = (value: string | null | undefined): ClientColorId | null =>
  CLIENT_COLORS.find(color => color.id === value)?.id ?? null;

export const clientColorValue = (value: string | null | undefined): string | null =>
  CLIENT_COLORS.find(color => color.id === normalizeClientColor(value))?.value ?? null;

export const orderCatalogForFavorites = <T extends { id: string }>(
  results: { exercise: T; relevanceScore: number }[],
  favoriteIds: ReadonlySet<string>,
  query: string,
): T[] => {
  // Preserve the search engine's rank. A favorite only breaks an exact-score tie.
  if (query.trim()) return [...results].sort((a, b) =>
    b.relevanceScore - a.relevanceScore ||
    Number(favoriteIds.has(b.exercise.id)) - Number(favoriteIds.has(a.exercise.id))
  ).map(result => result.exercise);
  return [...results].sort((a, b) =>
    Number(favoriteIds.has(b.exercise.id)) - Number(favoriteIds.has(a.exercise.id))
  ).map(result => result.exercise);
};

export const toggleFavoriteId = (ids: ReadonlySet<string>, id: string): Set<string> => {
  const next = new Set(ids);
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
};
