export type DataProviderId = 'supabase' | 'timeweb-api';

export interface DataProviderConfig {
  id: DataProviderId;
  apiBaseUrl: string | null;
}

export interface DataProviderCapabilities {
  auth: boolean;
  data: boolean;
  realtimeFeedback: 'supabase-realtime' | 'polling-or-sse';
}

/**
 * Deliberately small pre-migration boundary. Domain services will move behind
 * this interface incrementally; existing Supabase services remain canonical.
 */
export interface DataProviderBoundary {
  id: DataProviderId;
  ready: boolean;
  capabilities: DataProviderCapabilities;
  assertReady(): void;
}
