import { getTrainerId, supabase } from './supabase';
import type { Exercise } from './types';

export interface PreviousWorkoutPlanExercise {
  workoutExerciseId: string;
  exercise: Exercise;
  prescribedSets: number;
  sets: number;
  reps: number;
  rpe: number | null;
  rest: number;
  groupId: string | null;
  groupSlotId: string | null;
  groupOrder: number | null;
  continuationIndex: number;
  roundOffset: number;
  performedSets: PreviousWorkoutPerformedSet[];
}

export interface PreviousWorkoutPerformedSet {
  set_number: number;
  weight: number;
  reps: number;
  rpe: number | null;
  completed: boolean;
}

export interface PreviousWorkoutPlan {
  id: string;
  name: string;
  exercises: PreviousWorkoutPlanExercise[];
}

interface WorkoutExerciseRow {
  id: string;
  order_index: number;
  prescribed_sets: number;
  prescribed_reps: number;
  prescribed_rpe: number | null;
  rest_seconds: number;
  group_slot_id: string | null;
  continuation_index: number;
  round_offset: number;
  group_slot: { group_id: string | null; position: number | null } | null;
  exercise: Exercise | null;
  workout_exercise_sets: PreviousWorkoutPerformedSet[];
}

interface PreviousWorkoutAggregateRow {
  id: string;
  name: string;
  workout_exercises: WorkoutExerciseRow[];
}

const AGGREGATE_CACHE_MS = 30_000;
const aggregateCache = new Map<string, { loadedAt: number; request: Promise<PreviousWorkoutPlan> }>();

export async function loadPreviousWorkoutPlan(workoutId: string): Promise<PreviousWorkoutPlan> {
  const cached = aggregateCache.get(workoutId);
  if (cached && Date.now() - cached.loadedAt < AGGREGATE_CACHE_MS) return cached.request;

  const request = loadPreviousWorkoutPlanUncached(workoutId).catch(error => {
    aggregateCache.delete(workoutId);
    throw error;
  });
  aggregateCache.set(workoutId, { loadedAt: Date.now(), request });
  return request;
}

async function loadPreviousWorkoutPlanUncached(workoutId: string): Promise<PreviousWorkoutPlan> {
  const { data, error } = await supabase
    .from('workouts')
    .select(`
      id, name,
      workout_exercises(
        id, prescribed_sets, prescribed_reps, prescribed_rpe, rest_seconds,
        group_slot_id, continuation_index, round_offset, order_index,
        group_slot:workout_exercise_group_slots!workout_exercises_group_slot_fk(group_id, position),
        exercise:exercise_library!workout_exercises_exercise_id_fkey(*),
        workout_exercise_sets(set_number, weight, reps, rpe, completed)
      )
    `)
    .eq('id', workoutId)
    .eq('trainer_id', getTrainerId())
    .eq('status', 'completed')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Previous workout was not found');

  const workout = data as unknown as PreviousWorkoutAggregateRow;
  const rows = [...(workout.workout_exercises ?? [])]
    .sort((left, right) => left.order_index - right.order_index);

  return {
    id: workout.id,
    name: workout.name || 'Тренировка',
    exercises: rows
      .filter((row): row is WorkoutExerciseRow & { exercise: Exercise } => Boolean(row.exercise))
      .map(row => ({
        workoutExerciseId: row.id,
        exercise: row.exercise,
        prescribedSets: Math.max(0, Number(row.prescribed_sets) || 0),
        sets: row.workout_exercise_sets?.length ?? Math.max(0, Number(row.prescribed_sets) || 0),
        reps: Math.max(0, Number(row.prescribed_reps) || 0),
        rpe: row.prescribed_rpe == null ? null : Number(row.prescribed_rpe),
        rest: Math.max(0, Number(row.rest_seconds) || 0),
        groupId: row.group_slot?.group_id ?? null,
        groupSlotId: row.group_slot_id ?? null,
        groupOrder: row.group_slot?.position ?? null,
        continuationIndex: row.continuation_index ?? 0,
        roundOffset: row.round_offset ?? 0,
        performedSets: [...(row.workout_exercise_sets ?? [])]
          .sort((left, right) => left.set_number - right.set_number)
          .map(set => ({
            ...set,
            weight: Number(set.weight) || 0,
            reps: Number(set.reps) || 0,
            rpe: set.rpe == null ? null : Number(set.rpe),
          })),
      })),
  };
}
