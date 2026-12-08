import { recordSafeError } from './diagnostics';
import { supabase, captureTrainerIdentity, assertTrainerIdentityCurrent } from './supabase';
export interface ReferralItem {
  id: string; registered_at: string; rewarded: boolean;
  stage: 'awaiting_payment' | 'rewarded' | 'refunded'; reversed: boolean;
}
export interface ReferralDashboard {
  code: string; invited: string; qualified: string; earned_days: string;
  remaining_days: string; remaining_seconds: string; server_now: string;
  items: ReferralItem[]; next_cursor: string | null;
}
export async function loadReferrals(after: string | null = null): Promise<ReferralDashboard> {
  const identity = captureTrainerIdentity();
  const { data, error } = await supabase.rpc('get_my_referrals', { p_after: after });
  assertTrainerIdentityCurrent(identity);
  if (error) { recordSafeError('Referrals',error); throw error; }
  if (!data || !Array.isArray(data.items) || typeof data.code !== 'string') {
    const failure = new Error('Invalid referral response'); recordSafeError('Referrals',failure); throw failure;
  }
  return data as ReferralDashboard;
}
