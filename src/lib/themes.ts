export const ACCENT_THEMES = [
  { id: 'standard', label: 'Стандартная', pro: false },
  { id: 'olive', label: 'Оливковая', pro: true },
  { id: 'sand', label: 'Песочная', pro: true },
  { id: 'dusty-rose', label: 'Пыльная роза', pro: true },
] as const;

export type AccentTheme = typeof ACCENT_THEMES[number]['id'];
export const normalizeAccentTheme = (value: string | null | undefined): AccentTheme =>
  value === 'pink' ? 'dusty-rose' : ACCENT_THEMES.find(theme => theme.id === value)?.id ?? 'standard';
export const accentThemeStorageKey = (trainerId: string) => `coachflowAccentTheme:${trainerId}`;
export const readAccentTheme = (trainerId: string): AccentTheme => {
  const key = accentThemeStorageKey(trainerId);
  const stored = localStorage.getItem(key);
  const normalized = normalizeAccentTheme(stored);
  if (stored !== null && stored !== normalized) localStorage.setItem(key, normalized);
  return normalized;
};
