import { recordSafeError } from '../lib/diagnostics';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { canRestartWebApp, fetchWebRelease, restartWebApp } from '../lib/webAppUpdate';
import { acquireUpdateLock, releaseUpdateLock, getUpdateSafety, getUpdateSafetyRevision, subscribeUpdateSafety, inspectRetainedWorkoutRecovery, downloadRetainedWorkoutRecovery } from '../lib/updateSafety';
import { useTrialBusy } from '../lib/trialActivity';
import { pwaSaveSafety } from '../lib/pwaSaveSafety';

interface Props { screen: string; hasDraft?: boolean; trainerId?: string; onOpenWorkout?: (workoutId: string) => void }

const formIsOpen = () => {
  const visible = (element: Element) => element.getClientRects().length > 0;
  const dialog = [...document.querySelectorAll('[role="dialog"], .cf-sheet, .fixed.inset-0')].some(visible);
  const editing = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]), textarea')]
    .some(field => visible(field) && !field.readOnly && !field.disabled && Boolean(field.value));
  return dialog || editing;
};

export default function AppUpdateNotice({ screen, hasDraft = false, trainerId, onOpenWorkout }: Props) {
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
      } catch (error) {
        recordSafeError('PwaUpdate',error);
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

  // DOM forms can close without changing App props. Only re-render when guard state changes.
  const [, setFormOpen] = useState(false);
  useEffect(() => {
    if (!release || Capacitor.isNativePlatform()) return;
    let previous = formIsOpen();
    const checkForm = () => { const next=formIsOpen(); if (next!==previous) { previous=next; setFormOpen(next); } };
    const events = ['input','change','focusin','focusout'];
    events.forEach(event => document.addEventListener(event,checkForm));
    const observer = typeof MutationObserver !== 'undefined' ? new MutationObserver(checkForm) : null;
    observer?.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','disabled','readonly','class','style']});
    return () => { observer?.disconnect(); events.forEach(event=>document.removeEventListener(event,checkForm)); };
  }, [release]);
  useEffect(() => { setBlocked(false); }, [screen, hasDraft, mutations]);
  const unsaved = saves.failed > 0 || (saves.dirty > 0 && screen !== 'progression');
  const collapsed = release !== null && deferredBuildId === release;
  if (Capacitor.isNativePlatform() || screen === 'progression' || screen === 'workout-builder' || (!release && !unsaved)) return null;
  const recovery = () => { try { return inspectRetainedWorkoutRecovery(window.localStorage); } catch { return 'unreadable' as const; } };
  const retained = recovery();
  const isSafe = (preserveRecovery = false) => {
    try { const state = recovery(); return !busy && canRestartWebApp(screen, hasDraft, mutations, formIsOpen(), pwaSaveSafety.getSnapshot())
      && navigator.onLine && (state === 'none' || (preserveRecovery && state === 'retained')); }
    catch { return false; }
  };
  const idle = getUpdateSafety().operations === 0 && !getUpdateSafety().blocked && !getUpdateSafety().locked;
  const safe = isSafe() && idle;
  const safeRecovery = retained === 'retained' && isSafe(true) && idle;
  const apply = (preserveRecovery = false) => {
    if (!acquireUpdateLock(() => isSafe(preserveRecovery))) { setBlocked(true); return; }
    // Explicit, same-origin navigation; never clear or rewrite recovery storage.
    try { restartWebApp(); }
    catch { releaseUpdateLock(); setBlocked(true); }
  };
  const exportRecovery = () => {
    try { if (!trainerId || !downloadRetainedWorkoutRecovery(window.localStorage, trainerId)) setBlocked(true); } catch { setBlocked(true); }
  };
  const recoveryMessage = retained === 'unreadable' ? 'Не удалось прочитать локальный черновик. Скачайте его, прежде чем решать вопрос с обновлением.'
    : retained === 'retained' ? 'На устройстве есть сохранённые черновики. При обновлении они останутся на этом устройстве.' : null;
  const unsavedWorkout = trainerId ? pwaSaveSafety.unsavedWorkoutIds(trainerId)[0] : undefined;
  if (unsaved) return <aside className="cf-update-notice" data-compact="true" role="status" aria-live="polite">
    <p>Есть тренировки с несохранёнными изменениями. Вернитесь к тренировке, чтобы сохранить их.</p>
    {trainerId && retained !== 'none' && <button className="btn-ghost text-xs" onClick={exportRecovery}>Скачать черновики</button>}
    {unsavedWorkout && onOpenWorkout && <button type="button" className="btn-secondary text-xs" onClick={() => onOpenWorkout(unsavedWorkout)}>Открыть тренировку</button>}
  </aside>;
  if (collapsed && !unsaved) return <aside className="cf-update-notice" data-compact="true" role="status" aria-live="polite">
    {safeRecovery ? <button className="btn-primary text-xs" onClick={() => apply(true)}>Обновить, сохранив черновики</button> : <button className="btn-ghost text-xs" onClick={() => apply()} disabled={!safe}
      aria-describedby={!safe || blocked ? 'cf-update-blocked' : undefined}>Обновление доступно · Обновить</button>}
    {recoveryMessage && <p>{recoveryMessage}</p>}
    {trainerId && retained !== 'none' && <button className="btn-ghost text-xs" onClick={exportRecovery}>Скачать черновики</button>}
    {(!safe && !safeRecovery || blocked) && <p id="cf-update-blocked">Сохраните изменения, закройте формы и проверьте подключение.</p>}
  </aside>;
  return <aside className="cf-update-notice" role="status" aria-live="polite">
    <div><strong>{unsaved ? 'Есть несохранённые изменения' : 'Доступно обновление CoachMode'}</strong>
      <p>{saves.pending ? 'Дождитесь завершения сохранения. Обновление пока недоступно.' : unsaved
        ? 'Повторите сохранение. Структурные изменения нужно проверить в тренировке — автоматически они не повторяются.'
        : safe && !blocked ? 'Применится после перезапуска интерфейса.' : (safeRecovery || retained === 'unreadable') ? recoveryMessage : 'Завершите сохранение, закройте формы и проверьте подключение.'}</p></div>
    {release &&
    <div className="flex gap-2">
      {safeRecovery ? <button className="btn-primary text-xs" onClick={() => apply(true)}>Обновить, сохранив черновики</button> : <button className="btn-primary text-xs" onClick={() => apply()} disabled={!safe}>Обновить</button>}
      {trainerId && retained !== 'none' && <button className="btn-ghost text-xs" onClick={exportRecovery}>Скачать черновики</button>}
      <button className="btn-ghost text-xs" onClick={() => setDeferredBuildId(release)} disabled={getUpdateSafety().locked}>Позже</button>
    </div>}
  </aside>;
}
