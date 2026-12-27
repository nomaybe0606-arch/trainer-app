export interface HistoryDateSource {
  id: string; scheduled_date?: string | null; completed_at?: string | null;
}
// The recorded session day supports backdated workouts. Technical edits never
// determine history order. Completion day is a fallback for undated sessions.
export const workoutHistoryDate = (workout: HistoryDateSource) =>
  workout.scheduled_date || workout.completed_at?.slice(0, 10) || null;

// A UUID tie-breaker is useful for sorting, but cannot prove chronology.
export function strictlyEarlier(candidate: HistoryDateSource, current: HistoryDateSource) {
  const day = workoutHistoryDate(candidate), cutoff = workoutHistoryDate(current);
  if (!day || !cutoff || current.id === candidate.id) return false;
  if (day !== cutoff) return day < cutoff;
  return Boolean(candidate.completed_at && current.completed_at
    && Date.parse(candidate.completed_at) < Date.parse(current.completed_at));
}

export function compareWorkoutHistory(a: HistoryDateSource, b: HistoryDateSource) {
  return (workoutHistoryDate(b) ?? '').localeCompare(workoutHistoryDate(a) ?? '')
    || (b.completed_at ?? '').localeCompare(a.completed_at ?? '') || b.id.localeCompare(a.id);
}
