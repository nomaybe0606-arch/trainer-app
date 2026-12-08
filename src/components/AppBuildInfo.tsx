import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { APP_VERSION, LOADED_BUILD_ID, readServiceWorkerState, shortBuildId } from '../lib/appBuildInfo';
import { fetchWebRelease } from '../lib/webAppUpdate';

export default function AppBuildInfo() {
  const [status, setStatus] = useState('');
  const [checking, setChecking] = useState(false);
  const [serverBuild, setServerBuild] = useState<string | null>(null);
  const [worker, setWorker] = useState<Awaited<ReturnType<typeof readServiceWorkerState>> | null>(null);
  const [startupDebug, setStartupDebug] = useState(() => {
    try { return localStorage.getItem('coachmodePwaStartupDebug') === '1'; } catch { return false; }
  });
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);

  const check = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setStatus('Проверяем опубликованную сборку…');
    const timer = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const [release, state] = await Promise.all([
        fetchWebRelease(fetch, controller.signal),
        readServiceWorkerState(navigator.serviceWorker),
      ]);
      if (controller.signal.aborted) {
        if (request.current === controller) setStatus('Не удалось проверить сборку. Повторите при подключении к интернету.');
        return;
      }
      setWorker(state);
      setServerBuild(release?.buildId ?? null);
      setStatus(!release ? 'Не удалось проверить сборку. Повторите при подключении к интернету.'
        : release.buildId === LOADED_BUILD_ID ? 'Загружена актуальная сборка.'
          : 'Доступна другая сборка. Сохраните изменения и используйте «Обновить» в уведомлении.');
      if (release && release.buildId !== LOADED_BUILD_ID) window.dispatchEvent(new Event('coachflow:check-web-update'));
    } catch {
      if (request.current === controller) {
        setServerBuild(null);
        setStatus('Не удалось проверить сборку. Повторите при подключении к интернету.');
      }
    } finally {
      window.clearTimeout(timer);
      if (request.current === controller) { request.current = null; setChecking(false); }
    }
  };

  return <details className="pt-4 pb-2 text-center text-[11px] text-gray-500">
    <summary className="cursor-pointer list-none py-2" aria-label="Информация о сборке CoachMode">
      CoachMode v{APP_VERSION} · <span className="select-all">{shortBuildId(LOADED_BUILD_ID)}</span>
    </summary>
    <div className="space-y-2 pb-2">
      <p>Загруженная сборка: <span className="break-all select-all" data-loaded-build-id={LOADED_BUILD_ID}>{LOADED_BUILD_ID}</span></p>
      {Capacitor.isNativePlatform() ? <p>Android обновляется отдельно.</p> : <>
        <button type="button" className="btn-ghost text-xs" disabled={checking} onClick={() => { void check(); }}>Проверить сборку</button>
        <button type="button" className="btn-ghost text-xs" onClick={() => {
          try {
            if (startupDebug) localStorage.removeItem('coachmodePwaStartupDebug');
            else localStorage.setItem('coachmodePwaStartupDebug', '1');
            setStartupDebug(!startupDebug);
          } catch { setStatus('Диагностика недоступна: браузер не разрешил локальное хранение.'); }
        }}>{startupDebug ? 'Выключить диагностику запуска' : 'Включить диагностику запуска'}</button>
        {startupDebug && <p>Закройте приложение и откройте снова. Панель покажет этап запуска без данных аккаунта.</p>}
        {serverBuild && <p>На сервере: <span className="break-all select-all">{serverBuild}</span></p>}
        <p role="status">{status}</p>
        {worker && <p>{worker === 'none' ? 'Service Worker не используется.' : worker === 'present'
          ? 'Обнаружен Service Worker; его версия требует отдельной проверки.' : 'Состояние Service Worker недоступно.'}</p>}
      </>}
    </div>
  </details>;
}
