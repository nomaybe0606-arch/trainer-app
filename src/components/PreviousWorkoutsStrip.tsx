import { readableWorkoutDate } from '../lib/workoutPlanning';
import { compareWorkoutHistory, workoutHistoryDate } from '../lib/workoutHistoryOrder';
import Dumbbell from './CoachModeDumbbellIcon';
import { Calendar, Copy, Loader2 } from 'lucide-react';
import type { WorkoutCopyMode } from '../lib/workoutCopy';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getTrainerId, supabase, captureTrainerIdentity, isTrainerIdentityCurrent } from '../lib/supabase';
import { useWorkoutHoldPreview } from '../lib/useWorkoutHoldPreview';
import WorkoutHoldPreview from './WorkoutHoldPreview';
import { loadPreviousWorkoutPlan, type PreviousWorkoutPlan } from '../lib/previousWorkoutCopy';

interface PreviousWorkout {
  id: string;
  name: string;
  notes: string | null;
  scheduled_date: string | null;
  completed_at: string | null;
  workout_exercises: {
    id: string;
    order_index: number;
    prescribed_sets?: number;
    notes?: string | null;
    workout_exercise_sets?: {id:string}[];
    exercise: { name: string } | null;
  }[];
}

interface PreviousWorkoutExercise {
  id: string;
  workout_id: string;
  order_index: number;
  prescribed_sets?: number;
  notes?: string | null;
  workout_exercise_sets?: {id:string}[];
  exercise: { name: string } | null;
}

interface Props {
  clientId: string;
  excludeWorkoutId?: string;
  variant?: 'default' | 'builder';
  onCopyWorkout?: (workout: PreviousWorkoutPlan, mode?: WorkoutCopyMode) => void | Promise<void>;
}

export default function PreviousWorkoutsStrip({ clientId, excludeWorkoutId, onCopyWorkout, variant = 'default' }: Props) {
  const { preview, showPreview, closePreview } = useWorkoutHoldPreview();
  const copyLock = useRef(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const currentClient = useRef(clientId);currentClient.current=clientId;
  const [copyingId, setCopyingId] = useState<string | null>(null);
  const { data: workouts = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['previous-workout-previews', getTrainerId(), clientId, excludeWorkoutId],
    queryFn: async () => {
      let query = supabase
        .from('workouts')
        .select('id, name, notes, scheduled_date, completed_at')
        .eq('trainer_id', getTrainerId())
        .eq('client_id', clientId)
        .eq('status', 'completed')
        .order('id');
      if (excludeWorkoutId) query = query.neq('id', excludeWorkoutId);
      const all: PreviousWorkout[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await query.range(offset, offset + 499);
        if (error) throw error;
        all.push(...(data ?? []) as unknown as PreviousWorkout[]);
        if (!data || data.length < 500) break;
      }
      const previousWorkouts = all.sort(compareWorkoutHistory).slice(0, 8);
      if (previousWorkouts.length === 0) return [];

      const { data: exerciseRows, error: exercisesError } = await supabase
        .from('workout_exercises')
        .select('id, workout_id, order_index, prescribed_sets, notes, workout_exercise_sets(id), exercise:exercise_library!workout_exercises_exercise_id_fkey(name)')
        .in('workout_id', previousWorkouts.map(workout => workout.id))
        .order('order_index');
      if (exercisesError) throw exercisesError;

      const exercisesByWorkout = new Map<string, PreviousWorkoutExercise[]>();
      for (const row of (exerciseRows as unknown as PreviousWorkoutExercise[] | null) ?? []) {
        const rows = exercisesByWorkout.get(row.workout_id) ?? [];
        rows.push(row);
        exercisesByWorkout.set(row.workout_id, rows);
      }

      return previousWorkouts.map(workout => ({
        ...workout,
        workout_exercises: exercisesByWorkout.get(workout.id) ?? [],
      })) satisfies PreviousWorkout[];
    },
    enabled: Boolean(clientId),
  });

  if (!clientId) return null;
  if (!isLoading && !isError && workouts.length === 0) return variant==='builder'?<p className="py-3 text-sm text-gray-600">Завершённых тренировок пока нет. Добавьте упражнения или выберите шаблон.</p>:null;

  const copyWorkout = async (workoutId: string, mode: WorkoutCopyMode = 'repeat') => {
    if (!onCopyWorkout || copyLock.current) return;
    copyLock.current=true;
    const identity=captureTrainerIdentity();
    setCopyingId(workoutId);
    try {
      const source=await loadPreviousWorkoutPlan(workoutId);
      if(!mounted.current||currentClient.current!==clientId||!isTrainerIdentityCurrent(identity))return;
      if(source.clientId!==clientId)throw new Error('Client changed');
      await onCopyWorkout(source, mode);
    } catch (error) {
      console.error('Copy previous workout error:', error);
      alert('Не удалось повторить тренировку. Проверьте подключение и попробуйте ещё раз.');
    } finally {
      copyLock.current=false;
      if(mounted.current)setCopyingId(null);
    }
  };

  return (
    <section className="mt-4">
      <div className="mb-2 flex items-center justify-between px-0.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Предыдущие тренировки</h3>
        <span className="text-xs text-gray-600">Просмотр или повтор</span>
      </div>
      <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-2 scrollbar-none">
        {isLoading ? [1, 2].map(item => <div key={item} className="h-28 w-56 shrink-0 animate-pulse rounded-xl bg-gray-100" />) : isError ? (
          <button
            type="button"
            onClick={() => void refetch()}
            className="pressable w-56 shrink-0 rounded-xl border border-red-100 bg-red-50 p-3 text-left"
          >
            <p className="text-sm font-medium text-red-700">Не удалось загрузить историю</p>
            <p className="mt-1 text-xs text-red-500">Нажмите, чтобы повторить</p>
          </button>
        ) : workouts.map(workout => (
          <div
            key={workout.id}
            className={`${variant==='builder'?'w-64':'w-56'} shrink-0 snap-start rounded-xl border border-gray-100 bg-white p-3`}
          >
            <button type="button" className="w-full text-left" onClick={() => showPreview(workout)} aria-label={`Посмотреть тренировку ${workout.name || 'Тренировка'}`}>
            <div className="flex items-center gap-1.5 text-[10px] text-gray-400">
              <Calendar className="h-3 w-3" />
              <span>{variant==='builder'?readableWorkoutDate(workoutHistoryDate(workout)):workoutHistoryDate(workout) ?? 'Без даты'}</span>
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <p className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">{workout.name || 'Тренировка'}</p>
            </div>
            {variant==='builder'&&<p className="mt-2 text-xs text-gray-600">{workout.workout_exercises.length} упр. · {workout.workout_exercises.reduce((total,row)=>total+(row.workout_exercise_sets?.length??row.prescribed_sets??0),0)} подх.{(workout.notes||workout.workout_exercises.some(row=>row.notes))?' · Есть комментарий':''}</p>}
            <div className="mt-2 space-y-1">
              {workout.workout_exercises.slice(0, 3).map((item, index) => (
                <p key={item.id} className="flex items-center gap-1.5 truncate text-xs text-gray-600">
                  <Dumbbell className="h-3 w-3 shrink-0" />
                  {item.exercise?.name ?? `Упражнение ${index + 1}`}
                </p>
              ))}
              {workout.workout_exercises.length > 3 && <p className="text-[10px] text-gray-300">Ещё {workout.workout_exercises.length - 3}</p>}
            </div>
            </button>
            {onCopyWorkout && <button type="button" aria-label={`Повторить тренировку ${workout.name}`} disabled={Boolean(copyingId)} className="btn-ghost mt-2 min-h-11 w-full gap-1 text-sm text-primary-600" onClick={() => void copyWorkout(workout.id)}>
              {copyingId === workout.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />} Повторить
            </button>}
            {onCopyWorkout && <details className="mt-1 text-xs text-gray-500"><summary className="flex min-h-11 cursor-pointer items-center py-2">Другие действия</summary><button type="button" className="btn-ghost min-h-11 w-full text-xs" disabled={Boolean(copyingId)} onClick={()=>void copyWorkout(workout.id,'structure')}>Только структура</button></details>}
          </div>
        ))}
      </div>
      <WorkoutHoldPreview preview={preview} onClose={closePreview} />
    </section>
  );
}
