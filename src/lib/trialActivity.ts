import { useEffect, useId, useSyncExternalStore } from 'react';
const blockers = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(fn => fn());
export function useTrialActivity(busy: boolean) {
  const id = useId();
  useEffect(() => {
    if (busy) { blockers.add(id); emit(); }
    return () => { if (blockers.delete(id)) emit(); };
  }, [id, busy]);
}
export const getTrialBusy = () => blockers.size > 0;
export function useTrialBusy() {
  return useSyncExternalStore(fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, getTrialBusy);
}
