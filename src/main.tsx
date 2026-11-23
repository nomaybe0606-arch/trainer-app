import { installSafeDiagnostics, recordSafeError } from './lib/diagnostics';
import { prepareErrorMonitoring } from './lib/errorMonitoring';
import { prepareNativeRuntime } from './lib/nativeRuntime';
installSafeDiagnostics();
void prepareErrorMonitoring();
void prepareNativeRuntime().then(() => import('./mountApp')).catch(error => {
  recordSafeError('Startup',error);
  const root=document.getElementById('root');if(root)root.textContent='Не удалось загрузить CoachFlow. Проверьте подключение и откройте приложение снова. Сохранённые данные не удалены.';
});
