import { exerciseMediaBuildGuard } from './scripts/exerciseMediaBuildGuard';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { randomUUID } from 'node:crypto';

const supportedProviders = new Set(['supabase', 'timeweb-api']);

const validateEnv = (mode: string) => {
  const env = loadEnv(mode, '.', '');
  const provider = env.VITE_DATA_PROVIDER?.trim() || 'supabase';
  if (!supportedProviders.has(provider)) {
    throw new Error(`Unsupported VITE_DATA_PROVIDER: ${provider}`);
  }

  if (provider === 'timeweb-api') {
    if (mode === 'production') {
      throw new Error('The timeweb-api provider is not production-ready');
    }
    if (!env.VITE_API_BASE_URL) {
      throw new Error('VITE_API_BASE_URL is required for the timeweb-api provider');
    }
    try {
      new URL(env.VITE_API_BASE_URL);
    } catch {
      throw new Error('VITE_API_BASE_URL must be a valid URL');
    }
    return;
  }

  const requiredClientEnv = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const;
  const missing = requiredClientEnv.filter(key => !env[key]);

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  try {
    new URL(env.VITE_SUPABASE_URL);
  } catch {
    throw new Error('VITE_SUPABASE_URL must be a valid URL');
  }
};

export default defineConfig(({ mode }) => {
  validateEnv(mode);
  const buildId = randomUUID();

  return {
    define: { __COACHFLOW_BUILD_ID__: JSON.stringify(buildId) },
    plugins: [react(), exerciseMediaBuildGuard(), {
      name: 'coachflow-web-release',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'app-version.json', source: JSON.stringify({ app: 'coachflow', buildId }) });
      },
    }],
    optimizeDeps: {
      exclude: ['lucide-react'],
    },
  };
});
