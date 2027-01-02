// Web release probe. Native bundles are verified separately by nativeOta.
export interface WebRelease { app: 'coachflow'; buildId: string }

export function parseWebRelease(value: unknown): WebRelease | null {
  if (!value || typeof value !== 'object') return null;
  const release = value as Record<string, unknown>;
  return release.app === 'coachflow' && typeof release.buildId === 'string'
    && /^[a-zA-Z0-9-]{8,80}$/.test(release.buildId)
    ? { app: 'coachflow', buildId: release.buildId } : null;
}

export async function fetchWebRelease(fetcher: typeof fetch, signal: AbortSignal): Promise<WebRelease | null> {
  // Fixed relative URL. Send deployment-auth cookies only to this app's origin,
  // never to another origin (including a cross-origin authentication redirect).
  const response = await fetcher('/app-version.json', {
    cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal,
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return null;
  return parseWebRelease(await response.json());
}

// Conservative allowlist: editing screens and active workouts cannot restart.
export function canRestartWebApp(screen: string, hasDraft: boolean, mutationCount: number, formOpen: boolean,
  saves: { pending: number; failed: number; dirty: number } = { pending: 0, failed: 0, dirty: 0 }) {
  return !hasDraft && mutationCount === 0 && !formOpen && !saves.pending && !saves.failed && !saves.dirty
    && ['dashboard', 'clients', 'settings', 'templates', 'landing', 'public', 'privacy', 'login'].includes(screen);
}

/** A fresh same-origin navigation, rather than a potentially cached iOS reload. */
export function freshWebAppUrl(current: string, marker: string) {
  const url = new URL(current);
  url.searchParams.set('cm_update', marker);
  return url.href;
}
export function restartWebApp() {
  window.location.replace(freshWebAppUrl(window.location.href, `${Date.now()}-${Math.random().toString(36).slice(2,8)}`));
}
/** Live DOM condition shared by the notice and emergency section recovery. */
export const formIsOpen = () => {
  const visible = (element: Element) => element.getClientRects().length > 0;
  const dialog = [...document.querySelectorAll('[role="dialog"], .cf-sheet, .fixed.inset-0')].some(visible);
  const editing = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]), textarea')]
    .some(field => visible(field) && !field.readOnly && !field.disabled && Boolean(field.value));
  return dialog || editing;
};