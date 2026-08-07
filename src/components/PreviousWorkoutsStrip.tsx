import { Calendar, Dumbbell } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { getTrainerId, supabase } from '../lib/supabase';
import { useWorkoutHoldPreview } from '../lib/useWorkoutHoldPreview';
import WorkoutHoldPreview from './WorkoutHoldPreview';

interface PreviousWorkout {
  id: string;
  name: string;
  scheduled_date: string | null;
  completed_at: string | null;
  workout_exercises: {
    id: string;
    order_index: number;
    exercise: { name: string } | null;
  }[];
}

export default function PreviousWorkoutsStrip({ clientId, excludeWorkoutId }: { clientId: string; excludeWorkoutId?: string }) {
  const { preview, bindWorkoutPress } = useWorkoutHoldPreview();
  const { data: workouts = [], isLoading } = useQuery({
    queryKey: ['previous-workout-previews', getTrainerId(), clientId, excludeWorkoutId],
    queryFn: async () => {
      let query = supabase
        .from('workouts')
        .select('id, name, scheduled_date, completed_at, workout_exercises(id, order_index, exercise:exercise_library!workout_exercises_exercise_id_fkey(name))')
        .eq('trainer_id', getTrainerId())
        .eq('client_id', clientId)
        .eq('status', 'completed')
        .order('completed_at', { ascending: false })
        .limit(8);
      if (excludeWorkoutId) query = query.neq('id', excludeWorkoutId);
      const { data, error } = await query;
      if (error) throw error;
      return ((data as unknown as PreviousWorkout[] | null) ?? []).map(workout => ({
        ...workout,
        workout_exercises: [...(workout.workout_exercises ?? [])].sort((left, right) => left.order_index - right.order_index),
      }));
    },
    enabled: Boolean(clientId),
  });

  if (!isLoading && workouts.length === 0) return null;

  return (
    <section className="mt-4">
      <div className="mb-2 flex items-center justify-between px-0.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Предыдущие тренировки</h3>
        <span className="text-[10px] text-gray-300">Удерживайте для просмотра</span>
      </div>
      <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-2 scrollbar-none">
        {isLoading ? [1, 2].map(item => <div key={item} className="h-28 w-56 shrink-0 animate-pulse rounded-xl bg-gray-100" />) : workouts.map(workout => (
          <button
            key={workout.id}
            type="button"
            {...bindWorkoutPress(workout)}
            className="pressable w-56 shrink-0 snap-start select-none rounded-xl border border-gray-100 bg-white p-3 text-left [-webkit-touch-callout:none]"
          >
            <div className="flex items-center gap-1.5 text-[10px] text-gray-400">
              <Calendar className="h-3 w-3" />
              <span>{workout.scheduled_date ?? workout.completed_at?.slice(0, 10) ?? 'Без даты'}</span>
            </div>
            <p className="mt-1 truncate text-sm font-semibold text-gray-900">{workout.name || 'Тренировка'}</p>
            <div className="mt-2 space-y-1">
              {workout.workout_exercises.slice(0, 3).map((item, index) => (
                <p key={item.id} className="flex items-center gap-1.5 truncate text-[11px] text-gray-400">
                  <Dumbbell className="h-3 w-3 shrink-0" />
                  {item.exercise?.name ?? `Упражнение ${index + 1}`}
                </p>
              ))}
              {workout.workout_exercises.length > 3 && <p className="text-[10px] text-gray-300">Ещё {workout.workout_exercises.length - 3}</p>}
            </div>
          </button>
        ))}
      </div>
      <WorkoutHoldPreview preview={preview} />
    </section>
  );
}
