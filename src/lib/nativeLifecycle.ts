import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { supabase } from './supabase';

export function installNativeAuthLifecycle() {
  if (!Capacitor.isNativePlatform()) return;
  if (Capacitor.getPlatform() === 'android') {
    const systemBars = registerPlugin<{ setStyle(options: { style: string }): Promise<void> }>('SystemBars');
    const updateBars = () => {
      void systemBars.setStyle({ style: document.documentElement.classList.contains('dark') ? 'DARK' : 'LIGHT' });
    };
    updateBars();
    new MutationObserver(updateBars).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }
  // Native background events need not produce browser visibilitychange.
  void App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}
