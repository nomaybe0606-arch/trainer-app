import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './design-system.css';
import { installMobileBehavior } from './lib/mobileBehavior.ts';
import { installPressFeedback } from './lib/pressFeedback.ts';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PreferencesProvider } from './lib/preferences.tsx';

const queryClient = new QueryClient();
installMobileBehavior();
installPressFeedback();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <App />
      </PreferencesProvider>
    </QueryClientProvider>
  </StrictMode>
);
