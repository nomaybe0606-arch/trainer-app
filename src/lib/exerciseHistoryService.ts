import { getTrainerId, supabase } from './supabase';
import type { ExerciseHistoryTarget } from './exerciseHistoryMatching';
import { buildExerciseHistoryItems, type ClientExerciseHistoryItem, type HistoryWorkoutRow } from './exerciseHistoryModel';

export type { ExerciseHistoryTarget } from './exerciseHistoryMatching';

export type { ClientExerciseHistoryItem } from './exerciseHistoryModel';

export interface ExerciseHistoryPage { items: ClientExerciseHistoryItem[]; nextPage: number | null }

export async function loadExerciseHistory({ clientId, exerciseId, excludeWorkoutId, page = 0, pageSize = 10 }: {
  clientId: string; exerciseId: string; excludeWorkoutId?: string; page?: number; pageSize?: number;
}): Promise<ExerciseHistoryPage> {
  if (!clientId || !exerciseId) return { items: [], nextPage: null };
  const from = page * pageSize;
  let query = supabase.from('workouts').select(`
    id, name, scheduled_date, completed_at,
    workout_exercises!inner(
      id, order_index, notes,
      workout_exercise_sets(workout_exercise_id, set_number, weight, reps, variation_value, completed)
    )
  `)
    .eq('client_id', clientId).eq('trainer_id', getTrainerId()).eq('status', 'completed')
    .eq('workout_exercises.exercise_id', exerciseId)
    .order('completed_at', { ascending: false, nullsFirst: false })
    .order('scheduled_date', { ascending: false, nullsFirst: false })
    .range(from, from + pageSize);
  if (excludeWorkoutId) query = query.neq('id', excludeWorkoutId);
  const { data, error } = await query;
  if (error) throw error;
  const rows = (data as unknown as HistoryWorkoutRow[] | null) ?? [];
  const items = buildExerciseHistoryItems(rows.slice(0, pageSize));
  return { items, nextPage: rows.length > pageSize ? page + 1 : null };
}

export async function loadLatestExercisePerformance({ clientId, exerciseId, excludeWorkoutId }: {
  clientId: string; exerciseId: string; excludeWorkoutId?: string;
}) {
  const page = await loadExerciseHistory({ clientId, exerciseId, excludeWorkoutId, pageSize: 1 });
  return page.items[0];
}

export async function loadLatestExercisePerformances({ clientId, targets, excludeWorkoutId }: {
  clientId: string; targets: ExerciseHistoryTarget[]; excludeWorkoutId?: string;
}) {
  const uniqueTargets = [...new Map(targets.map(target => [target.id, target])).values()];
  const entries = await Promise.all(uniqueTargets.map(async target => [target.id,
    await loadLatestExercisePerformance({ clientId, exerciseId: target.id, excludeWorkoutId })] as const));
  return Object.fromEntries(entries) as Record<string, ClientExerciseHistoryItem | undefined>;
}
