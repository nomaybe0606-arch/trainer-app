import { useQuery } from '@tanstack/react-query';
import { supabase, getTrainerId, captureTrainerIdentity, assertTrainerIdentityCurrent } from './supabase';

export interface BillingOffer {
  amount_kopecks: number;
  baseline_kopecks: number;
  savings_kopecks: number;
  discount_percent: number;
  months: number;
}
export interface BillingQuote {
  welcomeEligible: boolean;
  paymentsEnabled: boolean;
  policyVersion: string;
  paidActive: boolean;
  paidAccessUntil: string | null;
  offers: Record<'monthly' | 'semiannual', BillingOffer>;
}

export function useBillingPreview() {
  const trainerId = getTrainerId();
  return useQuery({
    queryKey: ['billing-preview', trainerId],
    enabled: Boolean(trainerId),
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async () => {
      const identity = captureTrainerIdentity();
      const { data, error } = await supabase.rpc('get_my_billing_quote');
      assertTrainerIdentityCurrent(identity);
      if (error || typeof data?.welcome_eligible !== 'boolean' || !data.offers
        || !['monthly', 'semiannual'].every(period => Number.isSafeInteger(data.offers[period]?.amount_kopecks)
          && data.offers[period].amount_kopecks > 0)) throw new Error('Не удалось проверить предложение');
      return { welcomeEligible: data.welcome_eligible, paymentsEnabled: data.payments_enabled === true,
        policyVersion: data.policy_version, paidActive: data.paid_active === true,
        paidAccessUntil: typeof data.paid_access_until === 'string' ? data.paid_access_until : null, offers: data.offers } as BillingQuote;
    },
  });
}
