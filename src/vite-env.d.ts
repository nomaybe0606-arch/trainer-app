/// <reference types="vite/client" />
declare const __COACHFLOW_BUILD_ID__: string;

interface ImportMetaEnv {
  readonly VITE_BILLING_PREVIEW_ENABLED?: string;
  readonly VITE_ENABLE_ERROR_MONITORING?: string;
  readonly VITE_SENTRY_DSN?: string;
  readonly VITE_ENABLE_M35_BRIDGE?: string;
  readonly VITE_COACHFLOW_PROFILE?: 'test' | 'production';
  readonly VITE_DATA_PROVIDER?: 'supabase' | 'timeweb-api';
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_WEB_APP_URL?: string;
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PROJECT_ID?: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_USE_CLIENT_MEASUREMENTS_TABLE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
