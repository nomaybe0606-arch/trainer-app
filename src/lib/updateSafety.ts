// Shared synchronous guard for native bundle activation and real save operations.
const listeners = new Set<() => void>();
const blockers = new Set<symbol>();
let operations = 0;
let locked = false;
let revision = 0;
const emit = () => { revision++; listeners.forEach(fn => fn()); };
export const subscribeUpdateSafety = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getUpdateSafetyRevision = () => revision;
export const getUpdateSafety = () => ({ operations, locked, blocked: blockers.size > 0 });
export function setUpdateBlocker(key: symbol, blocked: boolean) {
  const changed = blocked ? !blockers.has(key) : blockers.has(key);
  if (blocked) blockers.add(key); else blockers.delete(key);
  if (changed) emit();
}
export function beginProtectedOperation() {
  if (locked) throw new Error('Применяется обновление. Дождитесь перезапуска приложения.');
  operations++; emit();
  let finished = false;
  return () => { if (!finished) { finished = true; operations--; emit(); } };
}
export function acquireUpdateLock(isSafe: () => boolean) {
  if (locked || operations > 0 || blockers.size > 0 || !isSafe()) return false;
  locked = true; emit(); return true;
}
export function releaseUpdateLock() { if (locked) { locked = false; emit(); } }
const protectedResponses=new WeakMap<Response,()=>void>();
/** Streaming consumers finish only after consuming/cancelling the body, not on headers. */
export function finishProtectedResponse(response:Response){protectedResponses.get(response)?.();protectedResponses.delete(response);}
export function protectedFetch(fetcher: typeof fetch): typeof fetch {
  return async (input, init) => {
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (['GET','HEAD','OPTIONS'].includes(method)) return fetcher(input, init);
    const finish = beginProtectedOperation();
    try {
      const response = await fetcher(input, init);
      if ([204,205,304].includes(response.status) || !response.body) { finish(); return response; }
      protectedResponses.set(response,finish);
      // Keep the guard until the SDK has consumed the response, not just its headers.
      for (const name of ['json','text','arrayBuffer','blob','formData'] as const) {
        const original = response[name].bind(response) as () => Promise<unknown>;
        Object.defineProperty(response,name,{value:() => original().finally(finish),configurable:true});
      }
      return response;
    } catch (error) { finish(); throw error; }
  };
}
export function hasRetainedWorkoutRecovery(storage: Storage) {
  try { for (let i=0;i<storage.length;i++) {
    const key=storage.key(i);
    if (key?.startsWith('coachflowWorkoutOperation:v42:')) {
      // A journal can survive a quota failure or interrupted local confirmation
      // even when the complete recovery snapshot is absent. Never reload blindly.
      try {
        const journal=JSON.parse(storage.getItem(key)??'null');
        if (!journal?.operation || journal.operation.outcome!=='rejected' || journal.receipt) return true;
      } catch { return true; }
      continue;
    }
    if (!key?.startsWith('coachflowWorkoutRecovery:') && !key?.startsWith('coachflowBuilderDraft:v1:') && !key?.startsWith('coachflowWorkoutAction:')) continue;
    try { const value=JSON.parse(storage.getItem(key)??'null');if(!value?.supersededBy&&(value?.dirty||value?.draft?.dirty||value?.pending||value?.conflict))return true; }
    catch { return true; } // Malformed retained data requires review before a reload.
  }
  return false; } catch { return true; }
}
