import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { supabase } from './supabase';
import { triggerLightHaptic } from './haptics';
import { LONG_PRESS_DELAY_MS, LONG_PRESS_MOVE_TOLERANCE_PX } from './interactionTimings';
import { useGestureClickGuard } from './useGestureClickGuard';

export interface WorkoutPreviewSource {
  id: string;
  name: string;
  scheduled_date?: string | null;
  completed_at?: string | null;
}

export interface WorkoutPreviewExercise {
  id: string;
  prescribed_sets: number;
  prescribed_reps: number;
  exercise: { name: string; muscle_group: string } | null;
  sets: { set_number: number; weight: number; reps: number; completed: boolean }[];
}

export interface WorkoutPreviewState {
  workout: WorkoutPreviewSource;
  exercises: WorkoutPreviewExercise[];
  loading: boolean;
}

async function fetchWorkoutPreview(workoutId: string) {
  const { data: exerciseRows, error: exercisesError } = await supabase
    .from('workout_exercises')
    .select('id, prescribed_sets, prescribed_reps, order_index, exercise:exercise_library!workout_exercises_exercise_id_fkey(name, muscle_group)')
    .eq('workout_id', workoutId)
    .order('order_index');
  if (exercisesError) throw exercisesError;

  const rows = (exerciseRows as unknown as Omit<WorkoutPreviewExercise, 'sets'>[] | null) ?? [];
  if (rows.length === 0) return [];
  const { data: setRows, error: setsError } = await supabase
    .from('workout_exercise_sets')
    .select('workout_exercise_id, set_number, weight, reps, completed')
    .in('workout_exercise_id', rows.map(row => row.id))
    .order('set_number');
  if (setsError) throw setsError;

  return rows.map(row => ({
    ...row,
    sets: (setRows ?? [])
      .filter(set => set.workout_exercise_id === row.id)
      .map(set => ({
        set_number: Number(set.set_number),
        weight: Number(set.weight) || 0,
        reps: Number(set.reps) || 0,
        completed: Boolean(set.completed),
      })),
  }));
}

export function useWorkoutHoldPreview() {
  const [preview, setPreview] = useState<WorkoutPreviewState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressStart = useRef({ x: 0, y: 0 });
  const pressElement = useRef<HTMLElement | null>(null);
  const { beginPointerSequence, suppressClickFrom, consumeIfSuppressed } = useGestureClickGuard();
  const previewActive = useRef(false);
  const cache = useRef(new Map<string, WorkoutPreviewExercise[]>());
  const pendingLoads = useRef(new Map<string, Promise<WorkoutPreviewExercise[]>>());

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const finishPress = useCallback(() => {
    clearTimer();
    previewActive.current = false;
    setPreview(null);
  }, [clearTimer]);

  const cancelPendingPress = useCallback(() => {
    if (!previewActive.current) clearTimer();
  }, [clearTimer]);

  useEffect(() => {
    if (!preview) return;
    const preventHeldTouchScroll = (event: TouchEvent) => event.preventDefault();
    window.addEventListener('pointerup', finishPress);
    window.addEventListener('pointercancel', finishPress);
    window.addEventListener('touchend', finishPress);
    window.addEventListener('touchcancel', finishPress);
    window.addEventListener('touchmove', preventHeldTouchScroll, { passive: false });
    window.addEventListener('blur', finishPress);
    return () => {
      window.removeEventListener('pointerup', finishPress);
      window.removeEventListener('pointercancel', finishPress);
      window.removeEventListener('touchend', finishPress);
      window.removeEventListener('touchcancel', finishPress);
      window.removeEventListener('touchmove', preventHeldTouchScroll);
      window.removeEventListener('blur', finishPress);
    };
  }, [finishPress, preview]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  useEffect(() => {
    const cancelPending = () => cancelPendingPress();
    window.addEventListener('pointerup', cancelPending);
    window.addEventListener('pointercancel', cancelPending);
    window.addEventListener('scroll', cancelPending, true);
    return () => {
      window.removeEventListener('pointerup', cancelPending);
      window.removeEventListener('pointercancel', cancelPending);
      window.removeEventListener('scroll', cancelPending, true);
    };
  }, [cancelPendingPress]);

  const loadPreview = useCallback(async (workout: WorkoutPreviewSource) => {
    const cached = cache.current.get(workout.id);
    if (cached) {
      setPreview(current => current?.workout.id === workout.id ? { ...current, exercises: cached, loading: false } : current);
      return;
    }

    let pending = pendingLoads.current.get(workout.id);
    if (!pending) {
      pending = fetchWorkoutPreview(workout.id);
      pendingLoads.current.set(workout.id, pending);
    }

    let exercises: WorkoutPreviewExercise[];
    try {
      exercises = await pending;
    } catch (error) {
      console.error('Load workout hold preview error:', error);
      exercises = [];
    } finally {
      pendingLoads.current.delete(workout.id);
    }
    cache.current.set(workout.id, exercises);
    setPreview(current => current?.workout.id === workout.id ? { ...current, exercises, loading: false } : current);
  }, []);

  const bindWorkoutPress = useCallback((workout: WorkoutPreviewSource, onClick?: () => void) => ({
    'data-interactive-gesture': true,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!event.isPrimary || event.button !== 0) return;
      clearTimer();
      beginPointerSequence();
      pressElement.current = event.currentTarget;
      pressStart.current = { x: event.clientX, y: event.clientY };
      void loadPreview(workout);
      timer.current = setTimeout(() => {
        suppressClickFrom(pressElement.current);
        previewActive.current = true;
        triggerLightHaptic();
        const cached = cache.current.get(workout.id);
        setPreview({ workout, exercises: cached ?? [], loading: !cached });
        if (!cached) void loadPreview(workout);
        timer.current = null;
      }, LONG_PRESS_DELAY_MS);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (previewActive.current) {
        event.preventDefault();
        return;
      }
      if (!timer.current) return;
      if (Math.hypot(event.clientX - pressStart.current.x, event.clientY - pressStart.current.y) > LONG_PRESS_MOVE_TOLERANCE_PX) clearTimer();
    },
    onPointerUp: finishPress,
    onPointerCancel: cancelPendingPress,
    onPointerLeave: cancelPendingPress,
    onContextMenu: (event: MouseEvent<HTMLElement>) => event.preventDefault(),
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (consumeIfSuppressed(event.currentTarget)) {
        event.preventDefault();
        return;
      }
      onClick?.();
    },
  }), [beginPointerSequence, cancelPendingPress, clearTimer, consumeIfSuppressed, finishPress, loadPreview, suppressClickFrom]);

  return { preview, bindWorkoutPress };
}
