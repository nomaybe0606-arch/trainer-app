import { compareWorkoutHistory, strictlyEarlier, workoutHistoryDate } from './workoutHistoryOrder';
import { withWorkoutRequestTimeout } from './workoutRequestTimeout';
import { recordSafeError } from './diagnostics';
import { getTrainerId, supabase } from './supabase';
import type { ExerciseHistoryTarget } from './exerciseHistoryMatching';
import { buildExerciseHistoryItems, type ClientExerciseHistoryItem, type HistoryWorkoutRow } from './exerciseHistoryModel';
export type { ExerciseHistoryTarget } from './exerciseHistoryMatching';
export type { ClientExerciseHistoryItem } from './exerciseHistoryModel';
export interface ExerciseHistoryPage { items: ClientExerciseHistoryItem[]; nextPage: number | null }

async function loadHistoryRows(clientId: string, exerciseIds: string[], trainerId: string,
  excludeWorkoutId: string | undefined, page: number, pageSize: number, completedReview = false) {
  let query = supabase.from('workouts').select(`
    id, name, scheduled_date, completed_at,
    workout_exercises!inner(
      *,
      workout_exercise_sets(*)
    )
  `).eq('client_id', clientId).eq('trainer_id', trainerId).eq('status', 'completed');
  query = exerciseIds.length === 1 ? query.eq('workout_exercises.exercise_id', exerciseIds[0])
    : query.in('workout_exercises.exercise_id', exerciseIds);
  if (excludeWorkoutId) query = query.neq('id', excludeWorkoutId);
  // A full relevant scan allows one coalesced chronology before pagination.
  const rows: HistoryWorkoutRow[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await withWorkoutRequestTimeout(signal => query.abortSignal(signal)
      .order('id').range(offset, offset + 499));
    if (error) { recordSafeError('History', error); throw error; }
    const chunk = (data as unknown as HistoryWorkoutRow[] | null) ?? [];
    rows.push(...chunk);
    if (chunk.length < 500) break;
  }
  let eligible = rows;
  if (excludeWorkoutId) {
    const { data: current, error } = await withWorkoutRequestTimeout(signal =>
      supabase.from('workouts').select('id, scheduled_date, completed_at')
        .eq('trainer_id', trainerId).eq('client_id', clientId).eq('id', excludeWorkoutId)
        .abortSignal(signal).maybeSingle());
    if (error) throw error;
    const day = current && workoutHistoryDate(current);
    if (completedReview && !current) throw new Error('Workout date unavailable');
    if (completedReview && current) eligible = rows.filter(row => strictlyEarlier(row, current));
    else if (day) eligible = rows.filter(row => (workoutHistoryDate(row) ?? '') <= day);
  }
  eligible.sort(compareWorkoutHistory);
  return eligible.slice(page * pageSize, (page + 1) * pageSize + 1);
}

export async function loadExerciseHistory({ clientId, exerciseId, excludeWorkoutId, page = 0, pageSize = 10 }: {
  clientId: string; exerciseId: string; excludeWorkoutId?: string; page?: number; pageSize?: number;
}): Promise<ExerciseHistoryPage> {
  if (!clientId || !exerciseId) return { items: [], nextPage: null };
  const rows = await loadHistoryRows(clientId, [exerciseId], getTrainerId(), excludeWorkoutId, page, pageSize);
  return { items: buildExerciseHistoryItems(rows.slice(0, pageSize)), nextPage: rows.length > pageSize ? page + 1 : null };
}

export async function loadLatestExercisePerformance({ clientId, exerciseId, excludeWorkoutId }: {
  clientId: string; exerciseId: string; excludeWorkoutId?: string;
}) {
  return (await loadLatestExercisePerformances({ clientId, targets: [{ id: exerciseId, name: '' }], excludeWorkoutId }))[exerciseId];
}

export async function loadLatestExercisePerformances({ clientId, targets, excludeWorkoutId, completedReview }: {
  clientId: string; targets: ExerciseHistoryTarget[]; excludeWorkoutId?: string; completedReview?: boolean;
}) {
  const ids = [...new Set(targets.map(target => target.id).filter(Boolean))];
  const result: Record<string, ClientExerciseHistoryItem | undefined> = Object.fromEntries(ids.map(id => [id, undefined]));
  if (!clientId || !ids.length) return result;
  const trainerId = getTrainerId();
  const rows = await loadHistoryRows(clientId, ids, trainerId, excludeWorkoutId, 0, Number.MAX_SAFE_INTEGER, completedReview);
  for (const id of ids) {
    const items = buildExerciseHistoryItems(rows.map(workout => ({ ...workout,
      workout_exercises: workout.workout_exercises.filter(exercise => exercise.exercise_id === id) })));
    if (items[0]) result[id] = { ...items[0], comparisonHistory: items.slice(1) };
  }
  return result;
}
