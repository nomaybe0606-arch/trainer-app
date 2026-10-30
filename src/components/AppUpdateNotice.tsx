import { useEffect, useState, useSyncExternalStore } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { canRestartWebApp, fetchWebRelease } from '../lib/webAppUpdate';
import { acquireUpdateLock, releaseUpdateLock, getUpdateSafety, getUpdateSafetyRevision, subscribeUpdateSafety, hasRetainedWorkoutRecovery } from '../lib/updateSafety';
import { useTrialBusy } from '../lib/trialActivity';
import { pwaSaveSafety } from '../lib/pwaSaveSafety';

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
  const [deferredBuildId, setDeferredBuildId] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const mutations = useIsMutating();
  const busy = useTrialBusy();
  useSyncExternalStore(subscribeUpdateSafety, getUpdateSafetyRevision);
  const saves = useSyncExternalStore(pwaSaveSafety.subscribe, pwaSaveSafety.getSnapshot);

  useEffect(() => {
    if (Capacitor.isNativePlatform() || !import.meta.env.PROD) return;
    let disposed = false;
    let inFlight = false;
    let recheckRequested = false;
    let lastCheck = -Infinity;
    let controller: AbortController | undefined;
    const check = async (force = false) => {
      if (document.visibilityState !== 'visible') return;
      if (inFlight) { recheckRequested ||= force; return; }
      const now = performance.now();
      if (!force && now - lastCheck < 60_000) return;
      lastCheck = now;
      inFlight = true;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 10_000);
      try {
        const next = await fetchWebRelease(fetch, controller.signal);
        if (!disposed && next) setRelease(next.buildId === __COACHFLOW_BUILD_ID__ ? null : next.buildId);
      } catch {
        // Offline/old deployment: keep the current interface and all user state.
      } finally {
        window.clearTimeout(timeout);
        inFlight = false;
        if (!disposed && recheckRequested) { recheckRequested = false; void check(true); }
      }
    };
    const resume = (event: Event) => { setBlocked(false); void check(event.type !== 'focus'); };
    void check();
    const interval = window.setInterval(() => { void check(); }, 5 * 60_000);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('coachflow:check-web-update', resume);
    return () => {
      disposed = true;
      controller?.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('coachflow:check-web-update', resume);
    };
  }, []);

  useEffect(() => { setBlocked(false); }, [screen, hasDraft, mutations]);
  const unsaved = saves.failed > 0 || (saves.dirty > 0 && screen !== 'progression');
  const collapsed = release !== null && deferredBuildId === release;
  if (Capacitor.isNativePlatform() || (!release && !unsaved)) return null;
  const isSafe = () => !busy && canRestartWebApp(screen, hasDraft, mutations, formIsOpen(), pwaSaveSafety.getSnapshot())
    && navigator.onLine && !hasRetainedWorkoutRecovery(window.localStorage);
  const safe = isSafe() && getUpdateSafety().operations === 0 && !getUpdateSafety().blocked && !getUpdateSafety().locked;
  const apply = () => {
    if (!acquireUpdateLock(isSafe)) {
      setBlocked(true);
      return;
    }
    // Explicit user action only. No storage clearing, SW activation, or auto reload.
    try { window.location.reload(); }
    catch { releaseUpdateLock(); setBlocked(true); }
  };
  const resolveUnsaved = () => {
    if (window.confirm('Часть изменений не сохранена. Сначала проверьте тренировку и попробуйте сохранить снова. Продолжить без этих несохранённых изменений? Они могут быть потеряны при обновлении.')) {
      pwaSaveSafety.acknowledgeUnsaved();
    }
  };
  if (collapsed && !unsaved) return <aside className="cf-update-notice" data-compact="true" role="status" aria-live="polite">
    <button className="btn-ghost text-xs" onClick={apply} disabled={!safe}
      aria-describedby={!safe || blocked ? 'cf-update-blocked' : undefined}>Обновление доступно · Обновить</button>
    {(!safe || blocked) && <p id="cf-update-blocked">Сохраните изменения, закройте формы и проверьте подключение.</p>}
  </aside>;
  return <aside className="cf-update-notice" role="status" aria-live="polite">
    <div><strong>{unsaved ? 'Есть несохранённые изменения' : 'Доступно обновление CoachFlow'}</strong>
      <p>{saves.pending ? 'Дождитесь завершения сохранения. Обновление пока недоступно.' : unsaved
        ? 'Повторите сохранение. Структурные изменения нужно проверить в тренировке — автоматически они не повторяются.'
        : safe && !blocked ? 'Применится после перезапуска интерфейса.' : 'Сохраните изменения, закройте формы и проверьте подключение.'}</p></div>
    {unsaved && <div className="flex flex-wrap gap-2 mb-2">
      {pwaSaveSafety.hasRetryableUnsaved() && <button className="btn-primary text-xs" disabled={saves.pending > 0} onClick={() => { void pwaSaveSafety.retryUnsaved(); }}>Повторить сохранение</button>}
      <button className="btn-ghost text-xs" disabled={saves.pending > 0} onClick={resolveUnsaved}>Продолжить без изменений…</button>
    </div>}
    {release &&
    <div className="flex gap-2">
      <button className="btn-primary text-xs" onClick={apply} disabled={!safe}>Обновить</button>
      <button className="btn-ghost text-xs" onClick={() => setDeferredBuildId(release)} disabled={getUpdateSafety().locked}>Позже</button>
    </div>}
  </aside>;
}
