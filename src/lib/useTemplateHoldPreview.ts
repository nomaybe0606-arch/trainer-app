import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { WorkoutTemplate } from './types';
import { supabase } from './supabase';
import { triggerLightHaptic } from './haptics';
import { LONG_PRESS_DELAY_MS, LONG_PRESS_MOVE_TOLERANCE_PX } from './interactionTimings';
import { useGestureClickGuard } from './useGestureClickGuard';

type PreviewTemplate = Pick<WorkoutTemplate, 'id' | 'name' | 'description'>;

export interface TemplatePreviewExercise {
  weight_unit?: import('./exerciseMeasurements').WeightUnit;
  measurement_type?: import('./exerciseMeasurements').MeasurementType;
  target_weight?: number|null;
  target_duration_seconds?: number|null;
  id: string;
  target_sets: number;
  target_reps: number;
  target_rpe: number | null;
  exercise: { name: string; muscle_group: string } | null;
}

export interface TemplatePreviewState {
  template: PreviewTemplate;
  exercises: TemplatePreviewExercise[];
  loading: boolean;
}

export function useTemplateHoldPreview() {
  const [preview, setPreview] = useState<TemplatePreviewState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressStart = useRef({ x: 0, y: 0 });
  const pressElement = useRef<HTMLElement | null>(null);
  const { beginPointerSequence, suppressClickFrom, consumeIfSuppressed } = useGestureClickGuard();
  const previewActive = useRef(false);
  const cache = useRef(new Map<string, TemplatePreviewExercise[]>());
  const pendingLoads = useRef(new Map<string, Promise<TemplatePreviewExercise[]>>());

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

  const loadPreview = useCallback(async (template: PreviewTemplate) => {
    const cached = cache.current.get(template.id);
    if (cached) {
      setPreview(current => current?.template.id === template.id ? { ...current, exercises: cached, loading: false } : current);
      return;
    }

    let pending = pendingLoads.current.get(template.id);
    if (!pending) {
      pending = (async () => {
        const { data, error } = await supabase
          .from('workout_template_exercises')
          .select('*, exercise:exercise_library(name, muscle_group)')
          .eq('template_id', template.id)
          .order('order_index');
        if (error) throw error;
        return (data as unknown as TemplatePreviewExercise[] | null) ?? [];
      })();
      pendingLoads.current.set(template.id, pending);
    }

    let exercises: TemplatePreviewExercise[];
    try {
      exercises = await pending;
    } catch (error) {
      console.error('Load template hold preview error:', error);
      exercises = [];
    } finally {
      pendingLoads.current.delete(template.id);
    }
    cache.current.set(template.id, exercises);
    setPreview(current => current?.template.id === template.id ? { ...current, exercises, loading: false } : current);
  }, []);

  const bindTemplatePress = useCallback((template: PreviewTemplate, onClick?: () => void) => ({
    'data-interactive-gesture': true,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!event.isPrimary || event.button !== 0) return;
      clearTimer();
      beginPointerSequence();
      pressElement.current = event.currentTarget;
      pressStart.current = { x: event.clientX, y: event.clientY };
      void loadPreview(template);
      timer.current = setTimeout(() => {
        suppressClickFrom(pressElement.current);
        previewActive.current = true;
        triggerLightHaptic();
        const cached = cache.current.get(template.id);
        setPreview({ template, exercises: cached ?? [], loading: !cached });
        if (!cached) void loadPreview(template);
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

  return { preview, bindTemplatePress };
}
