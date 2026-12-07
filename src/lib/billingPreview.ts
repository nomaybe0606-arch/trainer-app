import { useQuery } from '@tanstack/react-query';
import { supabase, getTrainerId } from './supabase';

// Enable only after the separate billing schema has been rehearsed and installed.
// Cloud M46 has no billing RPC yet; do not call a missing endpoint by default.
export function useBillingPreview() {
  const trainerId = getTrainerId();
  return useQuery({
    queryKey: ['billing-preview', trainerId],
    enabled: import.meta.env.VITE_BILLING_PREVIEW_ENABLED === 'true' && Boolean(trainerId),
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_billing_quote');
      if (error || typeof data?.welcome_eligible !== 'boolean') throw new Error('Не удалось проверить предложение');
      return { welcomeEligible: data.welcome_eligible as boolean };
    },
  });
}
