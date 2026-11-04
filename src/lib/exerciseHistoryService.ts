import { withWorkoutRequestTimeout } from './workoutRequestTimeout';
import { getTrainerId, supabase } from './supabase';
import type { ExerciseHistoryTarget } from './exerciseHistoryMatching';
import { buildExerciseHistoryItems, type ClientExerciseHistoryItem, type HistoryWorkoutRow } from './exerciseHistoryModel';
export type { ExerciseHistoryTarget } from './exerciseHistoryMatching';
export type { ClientExerciseHistoryItem } from './exerciseHistoryModel';
export interface ExerciseHistoryPage { items: ClientExerciseHistoryItem[]; nextPage: number | null }

async function loadHistoryRows(clientId: string, exerciseIds: string[], trainerId: string,
  excludeWorkoutId: string | undefined, page: number, pageSize: number) {
  let query = supabase.from('workouts').select(`
    id, name, scheduled_date, completed_at,
    workout_exercises!inner(
      id, exercise_id, order_index, notes,
      workout_exercise_sets(workout_exercise_id, set_number, weight, reps, variation_value, completed)
    )
  `).eq('client_id', clientId).eq('trainer_id', trainerId).eq('status', 'completed');
  query = exerciseIds.length === 1 ? query.eq('workout_exercises.exercise_id', exerciseIds[0])
    : query.in('workout_exercises.exercise_id', exerciseIds);
  if (excludeWorkoutId) query = query.neq('id', excludeWorkoutId);
  const from = page * pageSize;
  const { data, error } = await withWorkoutRequestTimeout(signal => query.abortSignal(signal).order('completed_at', { ascending: false, nullsFirst: false })
    .order('scheduled_date', { ascending: false, nullsFirst: false }).order('id', { ascending: false })
    .range(from, from + pageSize));
  if (error) throw error;
  return (data as unknown as HistoryWorkoutRow[] | null) ?? [];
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

export async function loadLatestExercisePerformances({ clientId, targets, excludeWorkoutId }: {
  clientId: string; targets: ExerciseHistoryTarget[]; excludeWorkoutId?: string;
}) {
  const ids = [...new Set(targets.map(target => target.id).filter(Boolean))];
  const result: Record<string, ClientExerciseHistoryItem | undefined> = Object.fromEntries(ids.map(id => [id, undefined]));
  if (!clientId || !ids.length) return result;
  const trainerId = getTrainerId(), pageSize = 20;
  const remaining = new Set(ids);
  // One client-scoped request per page serves all cards. Skip empty executions
  // without treating a search limit or network error as "never performed".
  for (let page = 0; page < 50; page += 1) {
    const rows = await loadHistoryRows(clientId, ids, trainerId, excludeWorkoutId, page, pageSize);
    for (const id of remaining) {
      const item = buildExerciseHistoryItems(rows.slice(0, pageSize).map(workout => ({ ...workout,
        workout_exercises: workout.workout_exercises.filter(exercise => exercise.exercise_id === id) })))[0];
      if (item) { result[id] = item; remaining.delete(id); }
    }
    if (!remaining.size || rows.length <= pageSize) return result;
  }
  throw new Error('Exercise history search limit reached');
}
