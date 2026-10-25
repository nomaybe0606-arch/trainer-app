import { hasVerifiedLegacyPro } from './serverCompatibility.ts';
import { serverTimeAt, type EntitlementSnapshot } from './trialModel.ts';
let snapshot: EntitlementSnapshot | null = null;
let receivedAt = 0;
const listeners = new Set<() => void>();
export const getEntitlementSnapshot = () => snapshot;
export const subscribeEntitlement = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function setEntitlementSnapshot(next: EntitlementSnapshot | null) {
  snapshot = next; receivedAt = performance.now();
  listeners.forEach(listener => listener());
}
export const getEntitlementReceivedAt = () => receivedAt;
export function serverHasPro(trainerId: string | null | undefined) {
  if (!trainerId) return false;
  if (!snapshot) return hasVerifiedLegacyPro(trainerId);
  if (snapshot.trainer_id !== trainerId || snapshot.plan !== 'pro') return false;
  if ('pro_access_ends_at' in snapshot) return snapshot.pro_access_ends_at === null || Boolean(snapshot.pro_access_ends_at && serverTimeAt(snapshot, receivedAt, performance.now()) < Date.parse(snapshot.pro_access_ends_at));
  return snapshot.source !== 'trial' || Boolean(snapshot.trial_ends_at &&
    serverTimeAt(snapshot, receivedAt, performance.now()) < Date.parse(snapshot.trial_ends_at));
}
