/// <reference types="vite/client" />
declare const __COACHFLOW_BUILD_ID__: string;
declare const __COACHFLOW_PWA_PREVIEW__: boolean;

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_USE_CLIENT_MEASUREMENTS_TABLE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
