import { resolveDataProviderConfig } from './config';
import { supabaseProviderBoundary } from './supabase';
import { createTimewebProviderBoundary } from './timeweb';
import type { DataProviderBoundary } from './types';

export type { DataProviderBoundary, DataProviderCapabilities, DataProviderConfig, DataProviderId } from './types';
export { getConfiguredDataProvider, resolveDataProviderConfig } from './config';

export function createDataProviderBoundary(env: ImportMetaEnv): DataProviderBoundary {
  const config = resolveDataProviderConfig(env);
  return config.id === 'supabase'
    ? supabaseProviderBoundary
    : createTimewebProviderBoundary(config);
}
