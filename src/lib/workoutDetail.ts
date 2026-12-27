import { withWorkoutRequestTimeout } from './workoutRequestTimeout';
import { supabase } from './supabase';
import type { Exercise } from './types';
import type { WeightUnit, MeasurementType } from './exerciseMeasurements';

export interface WorkoutDetailExercise {
  weight_unit?: WeightUnit;
  measurement_type?: MeasurementType;
  is_substitution?: boolean;
  original_exercise_id?: string | null;
  workout_id?: string;
  prescribed_duration_seconds?: number | null;
  prescribed_weight?: number | null;
  id: string;
  exercise_id: string;
  order_index: number;
  prescribed_sets: number;
  prescribed_reps: number;
  prescribed_rpe: number | null;
  rest_seconds: number;
  notes: string | null;
  group_slot_id: string | null;
  continuation_index: number;
  round_offset: number;
  group_slot: { id: string; group_id: string | null; position: number | null } | null;
  exercise: Exercise | null;
  workout_exercise_sets: WorkoutDetailSet[];
}

export interface WorkoutDetailSet {
  id: string;
  workout_exercise_id: string;
  set_number: number;
  weight: number | string | null;
  duration_seconds?: number | null;
  reps: number;
  rpe: number | string | null;
  variation_value: string | null;
  completed: boolean;
}

export interface WorkoutDetail {
  edit_revision?: string;
  id: string;
  client_id: string;
  trainer_id: string;
  template_id: string | null;
  name: string;
  status: string;
  scheduled_date: string | null;
  scheduled_time: string | null;
  updated_at: string;
  completed_at?: string | null;
  notes?: string | null;
  workout_exercises: WorkoutDetailExercise[];
}

export const workoutDetailQueryKey = (trainerId: string, workoutId: string) =>
  ['workouts', trainerId, 'detail', workoutId] as const;

export async function loadWorkoutDetail(trainerId: string, workoutId: string) {
  const { data, error } = await withWorkoutRequestTimeout(signal => supabase
    .from('workouts')
    .select(`
      *,
      scheduled_date, scheduled_time, updated_at,
      workout_exercises(
        *,
        group_slot:workout_exercise_group_slots!workout_exercises_group_slot_fk(id, group_id, position),
        exercise:exercise_library!workout_exercises_exercise_id_fkey(*),
        workout_exercise_sets(*)
      )
    `)
    .eq('id', workoutId)
    .eq('trainer_id', trainerId)
    .abortSignal(signal)
    .maybeSingle());

  if (error) throw error;
  if (!data) return null;

  const detail = data as unknown as WorkoutDetail;
  return {
    ...detail,
    workout_exercises: [...(detail.workout_exercises ?? [])]
      .sort((left, right) => left.order_index - right.order_index)
      .map(exercise => ({
        ...exercise,
        workout_exercise_sets: [...(exercise.workout_exercise_sets ?? [])]
          .sort((left, right) => left.set_number - right.set_number),
      })),
  };
}

export const workoutDetailQueryOptions = (trainerId: string, workoutId: string) => ({
  queryKey: workoutDetailQueryKey(trainerId, workoutId),
  enabled: Boolean(trainerId && workoutId),
  staleTime: 20_000,
  retry: false,
  queryFn: () => loadWorkoutDetail(trainerId, workoutId),
});
