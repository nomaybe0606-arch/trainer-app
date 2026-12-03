import { formatPerformance, type ExerciseMeasurement } from './exerciseMeasurements';
interface DraftSet {
  set_number?: number;
  weight?: number | null;
  duration_seconds?: number | null;
  reps?: number;
  rpe?: number | null;
  variation_value?: string | null;
  completed?: boolean;
}
interface DraftExercise extends ExerciseMeasurement {
  name?: string;
  exerciseName?: string;
  exercise?: { name?: string };
  notes?: string;
  sets: DraftSet[] | number;
  reps?: number;
}
interface ReadableDraft {
  name?: string;
  workoutName?: string;
  scheduledDate?: string | null;
  exercises?: DraftExercise[];
  entries?: DraftExercise[];
}

export function workoutDraftText(draft: ReadableDraft) {
  const lines = [draft.name || draft.workoutName || 'Тренировка', draft.scheduledDate || '', ''];
  for (const [index, exercise] of (draft.exercises ?? draft.entries ?? []).entries()) {
    lines.push(`${index + 1}. ${exercise.exerciseName || exercise.name || exercise.exercise?.name || 'Упражнение'}`);
    if (Array.isArray(exercise.sets)) {
      for (const [number, set] of exercise.sets.entries()) {
        const variation = ({ narrow:'Узкий', medium:'Средний', wide:'Широкий' } as Record<string,string>)[set.variation_value ?? ''];
        lines.push(`Подход ${set.set_number ?? number + 1}. ${formatPerformance(set.weight,set.reps??0,set.duration_seconds,exercise.weightUnit,exercise.measurementType)} ${set.completed ? 'Выполнен' : 'Не выполнен'}`);
        if (set.rpe != null) lines.push(`RPE ${set.rpe}`);
        if (variation) lines.push(`Хват / постановка ${variation.toLowerCase()}`);
      }
    } else { lines.push(`${exercise.sets} подхода × ${exercise.measurementType==='time'?`${exercise.durationSeconds??'—'} сек`:`${exercise.reps??'—'} повт.`}`); }
    if (exercise.notes) lines.push(`Комментарий. ${exercise.notes}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function downloadWorkoutDraft(draft: ReadableDraft) {
  const url = URL.createObjectURL(new Blob([workoutDraftText(draft)], { type:'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'CoachMate-тренировка.txt';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
