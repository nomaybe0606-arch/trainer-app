import { installSafeDiagnostics, recordSafeError } from './lib/diagnostics';
import { prepareErrorMonitoring } from './lib/errorMonitoring';
import { prepareNativeRuntime } from './lib/nativeRuntime';
import { startupStage } from './lib/startupStage';
installSafeDiagnostics();
startupStage(`JavaScript запущен · версия ${__COACHFLOW_BUILD_ID__.slice(0, 8)}`);
void prepareErrorMonitoring();
void prepareNativeRuntime().then(() => { startupStage('загружается интерфейс'); return import('./mountApp'); }).catch(error => {
  startupStage('ошибка загрузки интерфейса');
  recordSafeError('Startup',error);
  const root=document.getElementById('root');
  if (root) {
    const message=document.createElement('p');
    message.textContent='Не удалось загрузить CoachMode. Проверьте подключение. Сохранённые данные не удалены.';
    const retry=document.createElement('button');
    retry.type='button';retry.textContent='Повторить';retry.onclick=()=>window.location.reload();
    root.replaceChildren(message,retry);
    root.style.cssText='max-width:28rem;margin:25vh auto;padding:1.5rem;font:16px/1.5 system-ui;color:#374151';
    retry.style.cssText='margin-top:1rem;padding:.7rem 1rem;border-radius:.6rem;background:#374151;color:white';
  }
});
