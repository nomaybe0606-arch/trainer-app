// Web releases only. Native releases are installed as APKs, never downloaded OTA.
export interface WebRelease { app: 'coachflow'; buildId: string }
export interface WebReleaseResponse {
  status: number;
  redirected: boolean;
  contentType: 'application/json' | 'text/html' | 'other';
  responseOrigin: string | null;
  result: 'reading-json' | 'valid-release' | 'http-error' | 'non-json' | 'invalid-json' | 'invalid-release';
}

export function pwaDebugEnabled(preview: boolean, search: string): boolean {
  return preview && new URLSearchParams(search).get('pwa-debug') === '1';
}

export function parseWebRelease(value: unknown): WebRelease | null {
  if (!value || typeof value !== 'object') return null;
  const release = value as Record<string, unknown>;
  return release.app === 'coachflow' && typeof release.buildId === 'string'
    && /^[a-zA-Z0-9-]{8,80}$/.test(release.buildId)
    ? { app: 'coachflow', buildId: release.buildId } : null;
}

export async function fetchWebRelease(fetcher: typeof fetch, signal: AbortSignal,
  observe?: (response: WebReleaseResponse) => void): Promise<WebRelease | null> {
  // Fixed relative URL. Send deployment-auth cookies only to this app's origin,
  // never to another origin (including a cross-origin authentication redirect).
  const response = await fetcher('/app-version.json', {
    cache: 'no-store', credentials: 'same-origin', signal,
  });
  const contentType = response.headers.get('content-type') ?? '';
  // Allowlisted metadata only: never expose headers, body, URL query or errors'
  // raw messages (deployment-auth tokens can occur in redirected URLs).
  let responseOrigin: string | null = null;
  try { responseOrigin = new URL(response.url).origin; } catch { /* Synthetic response/no URL. */ }
  const report: WebReleaseResponse = {
    status: response.status, redirected: response.redirected, responseOrigin,
    contentType: contentType.includes('application/json') ? 'application/json'
      : contentType.includes('text/html') ? 'text/html' : 'other',
    result: !response.ok ? 'http-error' : !contentType.includes('application/json') ? 'non-json' : 'reading-json',
  };
  observe?.(report);
  if (!response.ok || report.contentType !== 'application/json') return null;
  let value: unknown;
  try { value = await response.json(); } catch (error) {
    observe?.({ ...report, result: 'invalid-json' });
    throw error;
  }
  const release = parseWebRelease(value);
  observe?.({ ...report, result: release ? 'valid-release' : 'invalid-release' });
  return release;
}

// Conservative allowlist: editing screens and active workouts cannot restart.
export function canRestartWebApp(screen: string, hasDraft: boolean, mutationCount: number, formOpen: boolean,
  saves: { pending: number; failed: number; dirty: number } = { pending: 0, failed: 0, dirty: 0 }) {
  return !hasDraft && mutationCount === 0 && !formOpen && !saves.pending && !saves.failed && !saves.dirty
    && ['dashboard', 'clients', 'settings', 'templates', 'landing', 'public', 'privacy', 'login'].includes(screen);
}
