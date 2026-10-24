import type { DataProviderBoundary, DataProviderConfig } from '../types';

export function createTimewebProviderBoundary(config: DataProviderConfig): DataProviderBoundary {
  return {
    id: 'timeweb-api',
    ready: false,
    capabilities: {
      auth: false,
      data: false,
      realtimeFeedback: 'polling-or-sse',
    },
    assertReady() {
      throw new Error(
        `The Timeweb API provider is a pre-migration stub (${config.apiBaseUrl ?? 'no API URL'}). `
        + 'Use the Supabase provider until the RU backend is qualified.',
      );
    },
  };
}
