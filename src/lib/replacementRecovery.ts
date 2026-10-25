// Operation journal only: no workout payload, no automatic replay.
// A lost response must remain read-only across an app restart until structure
// has been read back, even when the ordinary recovery draft still names A.
const key = (trainerId: string, workoutId: string) => `coachflowPendingReplacement:${trainerId}:${workoutId}`;
export function hasPendingReplacement(trainerId: string, workoutId: string) {
  try { return localStorage.getItem(key(trainerId, workoutId)) === 'pending'; }
  catch { return true; }
}
export function setReplacementPending(trainerId: string, workoutId: string, pending: boolean) {
  try {
    if (pending) localStorage.setItem(key(trainerId, workoutId), 'pending');
    else localStorage.removeItem(key(trainerId, workoutId));
    return true;
  } catch { return false; }
}
