export type EntitlementPlan = 'free' | 'pro';
export interface EntitlementSnapshot {
  trainer_id: string;
  plan: EntitlementPlan;
  source: 'trial' | 'beta' | 'manual' | 'billing' | 'referral' | null;
  pro_access_ends_at?: string | null;
  referral_remaining_days?: string;
  referral_remaining_seconds?: string;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  server_now: string;
  remaining_days: number;
  preferred_accent_theme: string | null;
  effective_accent_theme: string;
  free_access_fixed_at: string | null;
}
export function serverTimeAt(snapshot: EntitlementSnapshot, receivedAt: number, monotonicNow: number) {
  return Date.parse(snapshot.server_now) + Math.max(0, monotonicNow - receivedAt);
}
export function trialRemainingDays(snapshot: EntitlementSnapshot, receivedAt: number, monotonicNow: number) {
  if (!snapshot.trial_ends_at) return 0;
  return Math.max(0, Math.ceil((Date.parse(snapshot.trial_ends_at) - serverTimeAt(snapshot, receivedAt, monotonicNow)) / 86_400_000));
}
export const WORKOUT_ACCESS_MESSAGE = 'Доступ к этой тренировке ограничен. Окно завершения после окончания Pro — 3 часа. Черновик сохранён на этом устройстве; продолжить можно после восстановления Pro.';
