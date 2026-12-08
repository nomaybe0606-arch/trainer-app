import { installSafeDiagnostics, recordSafeError } from './lib/diagnostics';
import { prepareErrorMonitoring } from './lib/errorMonitoring';
import { prepareNativeRuntime } from './lib/nativeRuntime';
import { startupStage } from './lib/startupStage';
installSafeDiagnostics();
startupStage('JavaScript запущен');
void prepareErrorMonitoring();
void prepareNativeRuntime().then(() => { startupStage('загружается интерфейс'); return import('./mountApp'); }).catch(error => {
  startupStage('ошибка загрузки интерфейса');
  recordSafeError('Startup',error);
  const root=document.getElementById('root');if(root)root.textContent='Не удалось загрузить CoachMode. Проверьте подключение и откройте приложение снова. Сохранённые данные не удалены.';
});
