import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const requiredClientEnv = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const;

const validateEnv = (mode: string) => {
  const env = loadEnv(mode, '.', '');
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

  return {
    plugins: [react()],
    optimizeDeps: {
      exclude: ['lucide-react'],
    },
  };
});
