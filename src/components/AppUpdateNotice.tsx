import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { canRestartWebApp, fetchWebRelease, pwaDebugEnabled } from '../lib/webAppUpdate';
import { pwaSaveSafety } from '../lib/pwaSaveSafety';
import PwaUpdateDebug, { type PwaUpdateDiagnostics } from './PwaUpdateDebug';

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
  const preview = __COACHFLOW_PWA_PREVIEW__;
  const [debug, setDebug] = useState(() => pwaDebugEnabled(preview, window.location.search));
  const [diagnostics, setDiagnostics] = useState<PwaUpdateDiagnostics>({
    trigger: '—', eventAt: null, attemptAt: null, finishedAt: null, skip: null,
    result: 'not-checked', error: null, inFlight: false, response: null, serverBuildId: null,
  });
  const checkNow = useRef<() => void>(() => {});
  const mutations = useIsMutating();
  const saves = useSyncExternalStore(pwaSaveSafety.subscribe, pwaSaveSafety.getSnapshot);

  useEffect(() => {
    if (Capacitor.isNativePlatform() || !import.meta.env.PROD) return;
    let disposed = false;
    let inFlight = false;
    let lastCheck = 0;
    let controller: AbortController | undefined;
    const record = (patch: Partial<PwaUpdateDiagnostics>) => {
      if (preview && !disposed) setDiagnostics(previous => ({ ...previous, ...patch }));
    };
    const check = async (trigger = 'mount', force = false) => {
      const skip = document.visibilityState !== 'visible' ? 'hidden'
        : inFlight ? 'in-flight' : !force && Date.now() - lastCheck < 60_000 ? 'throttled-60s' : null;
      record({ trigger, eventAt: Date.now(), skip });
      if (skip) return;
      lastCheck = Date.now();
      inFlight = true;
      record({ attemptAt: lastCheck, finishedAt: null, inFlight: true,
        result: 'checking', error: null, response: null, serverBuildId: null });
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 10_000);
      try {
        const next = await fetchWebRelease(fetch, controller.signal,
          preview ? response => record({ response, result: response.result }) : undefined);
        if (!disposed && next && next.buildId !== __COACHFLOW_BUILD_ID__) setRelease(next.buildId);
        if (next) record({ serverBuildId: next.buildId,
          result: next.buildId !== __COACHFLOW_BUILD_ID__ ? 'update-available' : 'up-to-date' });
      } catch (error) {
        // Offline/old deployment: keep the current interface and all user state.
        record({ result: 'request-error', error: controller.signal.aborted ? 'abort-or-timeout'
          : error instanceof SyntaxError ? 'invalid-json' : 'network-or-read-error' });
      } finally {
        window.clearTimeout(timeout);
        inFlight = false;
        record({ finishedAt: Date.now(), inFlight: false });
      }
    };
    const resume = (event?: Event) => { setBlocked(false); void check(event?.type ?? 'resume'); };
    checkNow.current = () => { void check('manual', true); };
    void check();
    const interval = window.setInterval(() => { void check('timer'); }, 5 * 60_000);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    return () => {
      disposed = true;
      checkNow.current = () => {};
      controller?.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('focus', resume);
    };
  }, [preview]);

  useEffect(() => { setBlocked(false); }, [screen, hasDraft, mutations]);
  const unsaved = saves.failed > 0 || (saves.dirty > 0 && screen !== 'progression');
  const collapsed = release !== null && deferredBuildId === release;
  const toggleDebug = (enabled: boolean) => {
    if (!preview) return;
    const url = new URL(window.location.href);
    if (enabled) url.searchParams.set('pwa-debug', '1'); else url.searchParams.delete('pwa-debug');
    window.history.replaceState(window.history.state, '', url);
    setDebug(enabled);
  };
  const withDiagnostics = (notice: ReactNode) => {
    if (!preview || (!debug && screen !== 'settings')) return notice;
    return <>{notice}
      {debug ? <PwaUpdateDebug diagnostics={diagnostics} noticeState={unsaved ? 'unsaved-warning'
        : release ? collapsed ? 'compact' : 'full' : 'none'} deferredBuildId={deferredBuildId}
        blocked={blocked} saves={saves} onCheck={() => checkNow.current()} onClose={() => toggleDebug(false)} />
        : <div className="cf-pwa-debug-entry"><button className="btn-ghost text-xs" onClick={() => toggleDebug(true)}>Диагностика PWA · Preview</button></div>}
    </>;
  };
  if (!release && !unsaved) return withDiagnostics(null);
  const safe = canRestartWebApp(screen, hasDraft, mutations, false, saves);
  const apply = () => {
    if (!canRestartWebApp(screen, hasDraft, mutations, formIsOpen(), pwaSaveSafety.getSnapshot()) || !navigator.onLine) {
      setBlocked(true);
      return;
    }
    // Explicit user action only. No storage clearing, SW activation, or auto reload.
    window.location.reload();
  };
  const resolveUnsaved = () => {
    if (window.confirm('Часть изменений не сохранена. Сначала проверьте тренировку и попробуйте сохранить снова. Продолжить без этих несохранённых изменений? Они могут быть потеряны при обновлении.')) {
      pwaSaveSafety.acknowledgeUnsaved();
    }
  };
  if (collapsed && !unsaved) return withDiagnostics(<aside className="cf-update-notice" data-compact="true" role="status" aria-live="polite">
    <button className="btn-ghost text-xs" onClick={apply} disabled={!safe}
      aria-describedby={!safe || blocked ? 'cf-update-blocked' : undefined}>Обновление доступно · Обновить</button>
    {(!safe || blocked) && <p id="cf-update-blocked">Сохраните изменения, закройте формы и проверьте подключение.</p>}
  </aside>);
  return withDiagnostics(<aside className="cf-update-notice" role="status" aria-live="polite">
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
      <button className="btn-ghost text-xs" onClick={() => setDeferredBuildId(release)}>Позже</button>
    </div>}
  </aside>);
}
