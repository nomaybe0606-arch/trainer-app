import { useEffect, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getTrainerId } from './supabase';
import { loadEntitlement } from './entitlementAccess';
export { loadEntitlement } from './entitlementAccess';
import { getEntitlementSnapshot, getEntitlementReceivedAt, setEntitlementSnapshot, subscribeEntitlement } from './entitlementState';
import { trialRemainingDays } from './trialModel';
export function useEntitlement(trainerId = getTrainerId()) {
  const cache = useQueryClient();
  const snapshot = useSyncExternalStore(subscribeEntitlement, getEntitlementSnapshot);
  const query = useQuery({
    queryKey: ['entitlement', trainerId], queryFn: loadEntitlement, enabled: Boolean(trainerId),
    staleTime: 10_000, refetchInterval: 30_000, refetchOnWindowFocus: 'always', retry: 1,
  });
  const own = snapshot?.trainer_id === trainerId ? snapshot : null;
  const refetchEntitlement = query.refetch;
  const accessEndsAt = own && 'pro_access_ends_at' in own ? own.pro_access_ends_at : (own?.source === 'trial' ? own.trial_ends_at : null);
  const serverNow = own?.server_now;
  useEffect(() => {
    if (!trainerId) setEntitlementSnapshot(null);
  }, [trainerId]);
  useEffect(() => {
    // Mark protected caches stale. Do not replace an active workout's local edits.
    void cache.invalidateQueries({ predicate: q => ['clients','exercises'].includes(String(q.queryKey[0])) });
    void cache.invalidateQueries({ predicate: q => q.queryKey[0] === 'workouts', refetchType: 'none' });
  }, [cache, own?.plan, own?.source, own?.free_access_fixed_at]);
  useEffect(() => {
    if (!accessEndsAt || !serverNow) return;
    const ms = Date.parse(accessEndsAt) - Date.parse(serverNow);
    if (ms <= 0 || ms > 2_147_000_000) return;
    const timer = window.setTimeout(() => { void refetchEntitlement(); }, ms + 10);
    return () => window.clearTimeout(timer);
  }, [serverNow, accessEndsAt, refetchEntitlement]);
  return { entitlement: own, loading: query.isLoading, error: query.error,
    remainingDays: own ? trialRemainingDays(own, getEntitlementReceivedAt(), performance.now()) : 0 };
}
