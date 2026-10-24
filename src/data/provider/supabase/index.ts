import type { DataProviderBoundary } from '../types';

export const supabaseProviderBoundary: DataProviderBoundary = {
  id: 'supabase',
  ready: true,
  capabilities: {
    auth: true,
    data: true,
    realtimeFeedback: 'supabase-realtime',
  },
  assertReady() {},
};
