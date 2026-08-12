import { getTrainerId, supabase } from './supabase';
import type { Exercise } from './types';

export interface PreviousWorkoutPlanExercise {
  exercise: Exercise;
  sets: number;
  rest: number;
}

export interface PreviousWorkoutPlan {
  id: string;
  name: string;
  exercises: PreviousWorkoutPlanExercise[];
}

interface WorkoutExerciseRow {
  id: string;
  prescribed_sets: number;
  rest_seconds: number;
  exercise: Exercise | null;
}

export async function loadPreviousWorkoutPlan(workoutId: string): Promise<PreviousWorkoutPlan> {
  const { data: workout, error: workoutError } = await supabase
    .from('workouts')
    .select('id, name')
    .eq('id', workoutId)
    .eq('trainer_id', getTrainerId())
    .eq('status', 'completed')
    .maybeSingle();
  if (workoutError) throw workoutError;
  if (!workout) throw new Error('Previous workout was not found');

  const { data, error } = await supabase
    .from('workout_exercises')
    .select('id, prescribed_sets, rest_seconds, exercise:exercise_library!workout_exercises_exercise_id_fkey(*)')
    .eq('workout_id', workoutId)
    .order('order_index');
  if (error) throw error;

  const rows = (data as unknown as WorkoutExerciseRow[] | null) ?? [];
  const exerciseIds = rows.map(row => row.id);
  const setCountByExercise = new Map<string, number>();

  if (exerciseIds.length > 0) {
    const { data: sets, error: setsError } = await supabase
      .from('workout_exercise_sets')
      .select('workout_exercise_id')
      .in('workout_exercise_id', exerciseIds);
    if (setsError) throw setsError;
    for (const set of sets ?? []) {
      setCountByExercise.set(set.workout_exercise_id, (setCountByExercise.get(set.workout_exercise_id) ?? 0) + 1);
    }
  }

  return {
    id: workout.id,
    name: workout.name || 'Тренировка',
    exercises: rows
      .filter((row): row is WorkoutExerciseRow & { exercise: Exercise } => Boolean(row.exercise))
      .map(row => ({
        exercise: row.exercise,
        sets: setCountByExercise.get(row.id) ?? Math.max(0, Number(row.prescribed_sets) || 0),
        rest: Math.max(0, Number(row.rest_seconds) || 0),
      })),
  };
}
