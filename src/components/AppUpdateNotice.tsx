import { useEffect, useState, useSyncExternalStore } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { canRestartWebApp, fetchWebRelease } from '../lib/webAppUpdate';
import { acquireUpdateLock, releaseUpdateLock, getUpdateSafety, getUpdateSafetyRevision, subscribeUpdateSafety, hasRetainedWorkoutRecovery } from '../lib/updateSafety';
import { useTrialBusy } from '../lib/trialActivity';

interface Props { screen: string; hasDraft?: boolean }

const formIsOpen = () => {
  const visible = (element: Element) => element.getClientRects().length > 0;
  const dialog = [...document.querySelectorAll('[role="dialog"], .cf-sheet, .fixed.inset-0')].some(visible);
  const editing = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]), textarea')]
    .some(field => visible(field) && !field.readOnly && !field.disabled && Boolean(field.value));
  return dialog || editing;
};

export default function AppUpdateNotice({ screen, hasDraft = false }: Props) {
  const [release, setRelease] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const mutations = useIsMutating();
  const busy = useTrialBusy();
  useSyncExternalStore(subscribeUpdateSafety, getUpdateSafetyRevision);

  useEffect(() => {
    if (Capacitor.isNativePlatform() || !import.meta.env.PROD) return;
    let disposed = false;
    let inFlight = false;
    let lastCheck = 0;
    let controller: AbortController | undefined;
    const check = async () => {
      if (document.visibilityState !== 'visible' || inFlight || Date.now() - lastCheck < 60_000) return;
      lastCheck = Date.now();
      inFlight = true;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 10_000);
      try {
        const next = await fetchWebRelease(fetch, controller.signal);
        if (!disposed && next && next.buildId !== __COACHFLOW_BUILD_ID__) setRelease(next.buildId);
      } catch {
        // Offline/old deployment: keep the current interface and all user state.
      } finally {
        window.clearTimeout(timeout);
        inFlight = false;
      }
    };
    const resume = () => { setDismissed(false); setBlocked(false); void check(); };
    void check();
    const interval = window.setInterval(() => { void check(); }, 5 * 60_000);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    return () => {
      disposed = true;
      controller?.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('focus', resume);
    };
  }, []);

  useEffect(() => { setBlocked(false); }, [screen, hasDraft, mutations]);
  if (!release || dismissed) return null;
  const isSafe = () => !busy && canRestartWebApp(screen, hasDraft, mutations, formIsOpen())
    && navigator.onLine && !hasRetainedWorkoutRecovery(window.localStorage);
  const safe = isSafe() && getUpdateSafety().operations === 0 && !getUpdateSafety().locked;
  const apply = () => {
    if (!acquireUpdateLock(isSafe)) {
      setBlocked(true);
      return;
    }
    // Explicit user action only. No storage clearing, SW activation, or auto reload.
    try { window.location.reload(); }
    catch { releaseUpdateLock(); setBlocked(true); }
  };
  return <aside className="cf-update-notice" role="status" aria-live="polite">
    <div><strong>Доступно обновление CoachFlow</strong>
      <p>{safe && !blocked ? 'Применится после перезапуска интерфейса.' : 'Сохраните изменения, закройте формы и проверьте подключение.'}</p></div>
    <div className="flex gap-2">
      <button className="btn-primary text-xs" onClick={apply} disabled={!safe}>Обновить</button>
      <button className="btn-ghost text-xs" onClick={() => setDismissed(true)} disabled={getUpdateSafety().locked}>Позже</button>
    </div>
  </aside>;
}
