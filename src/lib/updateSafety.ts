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
const recoveryKey = (key: string) => key.startsWith('coachflowWorkoutRecovery:') || key.startsWith('coachflowBuilderDraft:v1:') || key.startsWith('coachflowWorkoutAction:') || key.startsWith('coachflowWorkoutOperation:v42:');
export type RetainedRecoveryState = 'none' | 'retained' | 'unreadable';
/** Inspect only recovery records, never auth. The exact strings stay in localStorage. */
export function inspectRetainedWorkoutRecovery(storage: Storage): RetainedRecoveryState {
  try {
    let retained = false;
    for (let i=0;i<storage.length;i++) {
      const key=storage.key(i);
      if (!key || !recoveryKey(key)) continue;
      const raw=storage.getItem(key);
      if (raw===null) return 'unreadable';
      const value=JSON.parse(raw);
      if (!value || typeof value!=='object' || Array.isArray(value)) return 'unreadable';
      if (key.startsWith('coachflowWorkoutOperation:v42:')) {
        if (!value.operation || typeof value.operation!=='object') return 'unreadable';
        if (value.operation.outcome!=='rejected' || value.receipt) retained=true;
      } else if (!value.supersededBy&&(value.dirty||value.draft?.dirty||value.pending||value.conflict)) retained=true;
      if (storage.getItem(key)!==raw) return 'unreadable';
    }
    return retained?'retained':'none';
  } catch { return 'unreadable'; }
}
export function hasRetainedWorkoutRecovery(storage: Storage) {
  return inspectRetainedWorkoutRecovery(storage)!=='none';
}
/** An explicit local download only; no payload logging, upload, deletion or rewriting. */
export function downloadRetainedWorkoutRecovery(storage: Storage, trainerId: string): boolean {
  try {
    if (!trainerId) return false;
    const records: Record<string,string> = Object.create(null);
    for(let i=0;i<storage.length;i++) {
      const key=storage.key(i); if(!key||!recoveryKey(key)||!['coachflowWorkoutRecovery:','coachflowBuilderDraft:v1:','coachflowWorkoutAction:','coachflowWorkoutOperation:v42:'].some(prefix=>key.startsWith(prefix+trainerId+':')))continue;
      const value=storage.getItem(key); if(value!==null)records[key]=value;
    }
    if (!Object.keys(records).length)return false;
    const url=URL.createObjectURL(new Blob([JSON.stringify({format:'coachmode-recovery-export-v1',records},null,2)],{type:'application/json'}));
    const link=document.createElement('a'); link.href=url; link.download='CoachMode-черновики.json'; document.body.append(link);link.click();link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
    return true;
  } catch { return false; }
}