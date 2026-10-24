import { prepareNativeRuntime } from './lib/nativeRuntime';
void prepareNativeRuntime().then(() => import('./mountApp')).catch(() => {
  const root=document.getElementById('root');if(root)root.textContent='Несовместимая сборка CoachFlow. Данные сохранены. Установите совместимый APK.';
});
