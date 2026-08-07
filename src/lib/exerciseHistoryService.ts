import { getTrainerId, supabase } from './supabase';
import type { ExerciseVariationValue } from './types';
import {
  matchHistoricalExerciseRows,
  selectPerformedHistorySets,
  type ExerciseHistoryTarget,
  type HistoricalExerciseRow,
  type HistoricalSetRow,
} from './exerciseHistoryMatching';

export type { ExerciseHistoryTarget } from './exerciseHistoryMatching';

export interface ClientExerciseHistoryItem {
  workoutId: string;
  workoutName: string;
  date: string | null;
  setCount: number;
  avgWeight: number;
  repsRange: string;
  lastWeight: number;
  lastReps: number;
  notes: string | null;
  variations: ExerciseVariationValue[];
}

interface CompletedWorkoutRow {
  id: string;
  name: string;
  scheduled_date: string | null;
  completed_at: string | null;
}

export async function loadClientExerciseHistory({
  clientId,
  targets,
  excludeWorkoutId,
  limitPerExercise = 3,
}: {
  clientId: string;
  targets: ExerciseHistoryTarget[];
  excludeWorkoutId?: string;
  limitPerExercise?: number;
}) {
  const uniqueTargets = [...new Map(targets.map(target => [target.id, target])).values()];
  const empty = Object.fromEntries(uniqueTargets.map(target => [target.id, []])) as Record<string, ClientExerciseHistoryItem[]>;
  if (!clientId || uniqueTargets.length === 0) return empty;

  let workoutsQuery = supabase
    .from('workouts')
    .select('id, name, scheduled_date, completed_at')
    .eq('client_id', clientId)
    .eq('trainer_id', getTrainerId())
    .eq('status', 'completed')
    .order('completed_at', { ascending: false, nullsFirst: false })
    .order('scheduled_date', { ascending: false, nullsFirst: false })
    .limit(200);
  if (excludeWorkoutId) workoutsQuery = workoutsQuery.neq('id', excludeWorkoutId);
  const { data: workoutData, error: workoutsError } = await workoutsQuery;
  if (workoutsError) throw workoutsError;
  const workouts = (workoutData as CompletedWorkoutRow[] | null) ?? [];
  if (workouts.length === 0) return empty;

  const { data: exerciseData, error: exercisesError } = await supabase
    .from('workout_exercises')
    .select(`
      id, workout_id, exercise_id, original_exercise_id, order_index, notes,
      exercise:exercise_library!workout_exercises_exercise_id_fkey(name, is_custom),
      original_exercise:exercise_library!workout_exercises_original_exercise_id_fkey(name, is_custom)
    `)
    .in('workout_id', workouts.map(workout => workout.id));
  if (exercisesError) throw exercisesError;
  const allExercises = (exerciseData as unknown as HistoricalExerciseRow[] | null) ?? [];

  const rowsByTarget = new Map<string, HistoricalExerciseRow[]>();
  uniqueTargets.forEach(target => {
    rowsByTarget.set(target.id, matchHistoricalExerciseRows(target, allExercises));
  });

  const relevantExerciseIds = [...new Set([...rowsByTarget.values()].flat().map(row => row.id))];
  if (relevantExerciseIds.length === 0) return empty;
  const { data: setData, error: setsError } = await supabase
    .from('workout_exercise_sets')
    .select('workout_exercise_id, set_number, weight, reps, variation_value, completed')
    .in('workout_exercise_id', relevantExerciseIds)
    .order('set_number');
  if (setsError) throw setsError;
  const allSets = ((setData as HistoricalSetRow[] | null) ?? []).map(set => ({
    ...set,
    weight: Number(set.weight) || 0,
    reps: Number(set.reps) || 0,
  }));
  const workoutOrder = new Map(workouts.map((workout, index) => [workout.id, index]));
  const workoutMeta = new Map(workouts.map(workout => [workout.id, workout]));

  uniqueTargets.forEach(target => {
    const rows = rowsByTarget.get(target.id) ?? [];
    const byWorkout = new Map<string, HistoricalExerciseRow[]>();
    rows.forEach(row => byWorkout.set(row.workout_id, [...(byWorkout.get(row.workout_id) ?? []), row]));
    const items = [...byWorkout.entries()]
      .sort((left, right) => (workoutOrder.get(left[0]) ?? Number.MAX_SAFE_INTEGER) - (workoutOrder.get(right[0]) ?? Number.MAX_SAFE_INTEGER))
      .flatMap(([workoutId, workoutExercises]) => {
        const rowIds = new Set(workoutExercises.map(row => row.id));
        const rowOrder = new Map(workoutExercises.map(row => [row.id, row.order_index]));
        const candidateSets = allSets
          .filter(set => rowIds.has(set.workout_exercise_id))
          .sort((left, right) =>
            (rowOrder.get(left.workout_exercise_id) ?? 0) - (rowOrder.get(right.workout_exercise_id) ?? 0) ||
            left.set_number - right.set_number
          );
        const performedSets = selectPerformedHistorySets(candidateSets);
        if (performedSets.length === 0) return [];
        const weights = performedSets.map(set => set.weight).filter(weight => weight > 0);
        const reps = performedSets.map(set => set.reps).filter(repsValue => repsValue > 0);
        const lastSet = performedSets[performedSets.length - 1]!;
        const workout = workoutMeta.get(workoutId);
        const notes = workoutExercises.map(row => row.notes?.trim()).filter(Boolean).join(' · ') || null;
        return [{
          workoutId,
          workoutName: workout?.name ?? 'Тренировка',
          date: workout?.scheduled_date ?? workout?.completed_at?.slice(0, 10) ?? null,
          setCount: performedSets.length,
          avgWeight: weights.length ? Math.round((weights.reduce((sum, weight) => sum + weight, 0) / weights.length) * 10) / 10 : 0,
          repsRange: reps.length ? `${Math.min(...reps)}-${Math.max(...reps)}` : '-',
          lastWeight: lastSet.weight,
          lastReps: lastSet.reps,
          notes,
          variations: [...new Set(performedSets.map(set => set.variation_value).filter((value): value is ExerciseVariationValue => Boolean(value)))],
        }];
      })
      .slice(0, limitPerExercise);
    empty[target.id] = items;
  });

  return empty;
}
