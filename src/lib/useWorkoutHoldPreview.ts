import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { triggerLightHaptic } from './haptics';
import { LONG_PRESS_DELAY_MS, LONG_PRESS_MOVE_TOLERANCE_PX } from './interactionTimings';
import { useGestureClickGuard } from './useGestureClickGuard';
import { loadPreviousWorkoutPlan } from './previousWorkoutCopy';
import type { ExerciseMeasurement } from './exerciseMeasurements';

export interface WorkoutPreviewSource {
  id: string;
  name: string;
  notes?: string | null;
  scheduled_date?: string | null;
  completed_at?: string | null;
}

export interface WorkoutPreviewExercise extends ExerciseMeasurement {
  notes: string | null;
  id: string;
  prescribed_sets: number;
  prescribed_reps: number;
  exercise: { name: string; muscle_group: string } | null;
  sets: { set_number: number; weight: number|null; reps: number; duration_seconds?:number|null; completed?: boolean | null }[];
}

export interface WorkoutPreviewState {
  workout: WorkoutPreviewSource;
  exercises: WorkoutPreviewExercise[];
  loading: boolean;
}

async function fetchWorkoutPreview(workoutId: string) {
  const workout = await loadPreviousWorkoutPlan(workoutId);
  return workout.exercises.map(item => ({
    id: item.workoutExerciseId,
    notes: item.notes,
    prescribed_sets: item.prescribedSets,
    prescribed_reps: item.reps,
    weightUnit:item.weightUnit,measurementType:item.measurementType,durationSeconds:item.durationSeconds,
    exercise: { name: item.exercise.name, muscle_group: item.exercise.muscle_group },
    sets: item.performedSets.map(set => ({
      set_number: set.set_number,
      weight: set.weight,
      reps: set.reps,
      duration_seconds:set.duration_seconds,
      completed: set.completed,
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
  const stickyPreview = useRef(false);
  const cache = useRef(new Map<string, WorkoutPreviewExercise[]>());
  const pendingLoads = useRef(new Map<string, Promise<WorkoutPreviewExercise[]>>());

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const finishPress = useCallback(() => {
    clearTimer();
    previewActive.current = false;
    if (!stickyPreview.current) setPreview(null);
  }, [clearTimer]);

  const cancelPendingPress = useCallback(() => {
    if (!previewActive.current) clearTimer();
  }, [clearTimer]);

  useEffect(() => {
    if (!preview || stickyPreview.current) return;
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

  const showPreview = useCallback((workout: WorkoutPreviewSource) => {
    clearTimer();
    stickyPreview.current = true;
    const cached = cache.current.get(workout.id);
    setPreview({ workout, exercises: cached ?? [], loading: !cached });
    if (!cached) void loadPreview(workout);
  }, [clearTimer, loadPreview]);
  const closePreview = useCallback(() => {
    stickyPreview.current = false;
    setPreview(null);
  }, []);

  const bindWorkoutPress = useCallback((workout: WorkoutPreviewSource, onClick?: () => void) => ({
    'data-interactive-gesture': true,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!event.isPrimary || event.button !== 0) return;
      clearTimer();
      beginPointerSequence();
      pressElement.current = event.currentTarget;
      pressStart.current = { x: event.clientX, y: event.clientY };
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

  return { preview, bindWorkoutPress, showPreview, closePreview };
}
