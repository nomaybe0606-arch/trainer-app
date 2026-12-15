export type NavigationTab = 'dashboard' | 'clients' | 'ai' | 'workout-builder' | 'settings';

export const DEFAULT_NAVIGATION: NavigationTab[] = ['dashboard', 'clients', 'ai', 'workout-builder', 'settings'];
export const MAX_NAVIGATION_TABS = 5;
export const navigationChangedEvent = 'coachmode:navigation-changed';

const available = new Set<NavigationTab>(DEFAULT_NAVIGATION);
const keyFor = (trainerId: string) => `coachmode:navigation:${trainerId}`;

export function normalizeNavigation(value: unknown): NavigationTab[] {
  if (!Array.isArray(value)) return [...DEFAULT_NAVIGATION];
  const tabs = [...new Set(value.filter((tab): tab is NavigationTab => typeof tab === 'string' && available.has(tab as NavigationTab)))].slice(0, MAX_NAVIGATION_TABS);
  if (!tabs.includes('settings')) {
    if (tabs.length < MAX_NAVIGATION_TABS) tabs.push('settings');
    else tabs.splice(tabs.length - 1, 1, 'settings');
  }
  return tabs;
}

export function readNavigation(trainerId: string): NavigationTab[] {
  if (!trainerId) return [...DEFAULT_NAVIGATION];
  try {
    const stored = localStorage.getItem(keyFor(trainerId));
    return stored ? normalizeNavigation(JSON.parse(stored)) : [...DEFAULT_NAVIGATION];
  } catch { return [...DEFAULT_NAVIGATION]; }
}

export function saveNavigation(trainerId: string, tabs: NavigationTab[]) {
  if (!trainerId) return;
  localStorage.setItem(keyFor(trainerId), JSON.stringify(normalizeNavigation(tabs)));
  window.dispatchEvent(new CustomEvent(navigationChangedEvent, { detail: trainerId }));
}
