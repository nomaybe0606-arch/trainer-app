import { StrictMode } from 'react';
import NativeStartupReady from './components/NativeStartupReady';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { startupStage } from './lib/startupStage';
import './index.css';
import './design-system.css';
import { installMobileBehavior } from './lib/mobileBehavior.ts';
import { installPressFeedback } from './lib/pressFeedback.ts';
import { installNativeAuthLifecycle } from './lib/nativeLifecycle.ts';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PreferencesProvider } from './lib/preferences.tsx';

const queryClient = new QueryClient();
startupStage('интерфейс загружен');
installMobileBehavior();
installPressFeedback();
installNativeAuthLifecycle();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <NativeStartupReady><App /></NativeStartupReady>
      </PreferencesProvider>
    </QueryClientProvider>
  </StrictMode>
);
