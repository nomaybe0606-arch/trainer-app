import type { DataProviderConfig, DataProviderId } from './types';

type ProviderEnvironment = Pick<ImportMetaEnv, 'VITE_DATA_PROVIDER' | 'VITE_API_BASE_URL'>;

const supportedProviders = new Set<DataProviderId>(['supabase', 'timeweb-api']);

export function resolveDataProviderConfig(env: ProviderEnvironment): DataProviderConfig {
  const requested = env.VITE_DATA_PROVIDER?.trim() || 'supabase';
  if (!supportedProviders.has(requested as DataProviderId)) {
    throw new Error(`Unsupported VITE_DATA_PROVIDER: ${requested}`);
  }

  if (requested === 'supabase') {
    return { id: 'supabase', apiBaseUrl: null };
  }

  const apiBaseUrl = env.VITE_API_BASE_URL?.trim();
  if (!apiBaseUrl) {
    throw new Error('VITE_API_BASE_URL is required for the timeweb-api provider');
  }

  const parsed = new URL(apiBaseUrl);
  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error('VITE_API_BASE_URL must use HTTPS outside local development');
  }

  return { id: 'timeweb-api', apiBaseUrl: parsed.toString().replace(/\/$/, '') };
}

export const getConfiguredDataProvider = () => resolveDataProviderConfig(import.meta.env);
