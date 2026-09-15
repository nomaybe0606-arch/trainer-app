const CATEGORY_ORDER = [
  'Спина', 'Грудь', 'Квадрицепс', 'Ноги', 'Ягодичные', 'Бицепс бедра',
  'Плечи', 'Бицепс', 'Трицепс', 'Икры', 'Предплечья', 'Пресс', 'Кор',
] as const;

const categoryRank = new Map<string, number>(CATEGORY_ORDER.map((name, index) => [name, index]));

export function orderExerciseCategories(categories: Iterable<string>): string[] {
  const available = [...new Set(categories)].filter(category => category && category !== 'all');
  return [
    'all',
    ...available.sort((left, right) => {
      if (left === 'Кардио') return 1;
      if (right === 'Кардио') return -1;
      return (categoryRank.get(left) ?? CATEGORY_ORDER.length)
        - (categoryRank.get(right) ?? CATEGORY_ORDER.length)
        || left.localeCompare(right, 'ru');
    }),
  ];
}
