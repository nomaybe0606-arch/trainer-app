import { selectPerformedHistorySets } from '../lib/exerciseHistoryMatching';
import { workoutHistoryDate } from '../lib/workoutHistoryOrder';
import Dumbbell from './CoachModeDumbbellIcon';

import type { WorkoutPreviewState } from '../lib/useWorkoutHoldPreview';
import HoldPreviewShell from './HoldPreviewShell';
import { formatPerformance } from '../lib/exerciseMeasurements';
import WorkoutHistoryComment from './WorkoutHistoryComment';

const workoutDate = (preview: WorkoutPreviewState) => workoutHistoryDate(preview.workout) ?? 'Без даты';

export default function WorkoutHoldPreview({ preview, onClose }: { preview: WorkoutPreviewState | null; onClose?: () => void }) {
  if (!preview) return null;

  return (
    <HoldPreviewShell title={preview.workout.name || 'Тренировка'} subtitle={`Завершена · ${workoutDate(preview)}`} onClose={onClose}>
      <div className="px-2"><WorkoutHistoryComment notes={preview.workout.notes} /></div>
      {preview.loading ? (
        <div className="flex items-center justify-center py-8">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600" />
        </div>
      ) : preview.exercises.length > 0 ? (
        preview.exercises.map((item, index) => {
          const shownSets = selectPerformedHistorySets(item.sets);
          const legacySets = item.sets.filter(set => set.completed !== true);
          return (
            <div key={item.id} className="flex items-start gap-3 rounded-xl px-2.5 py-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
                <Dumbbell className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-medium text-gray-800">{item.exercise?.name ?? `Упражнение ${index + 1}`}</p>
                <p className="mt-0.5 text-[11px] text-gray-900">
                  {item.exercise?.muscle_group ? `${item.exercise.muscle_group} · ` : ''}
                  {shownSets.length > 0
                    ? shownSets.map(set => formatPerformance(set.weight,set.reps,set.duration_seconds,item.weightUnit,item.measurementType)).join(' · ')
                    : 'Нет подтверждённых выполненных подходов'}
                </p>
                {legacySets.length > 0 && <details className="mt-1 text-xs text-gray-500"><summary>Неотмеченные значения · выполнение не подтверждено</summary>{legacySets.map((set, i) => <p key={i}>{formatPerformance(set.weight, set.reps, set.duration_seconds, item.weightUnit, item.measurementType)}</p>)}</details>}
                {item.notes?.trim() && <details className="mt-1 text-xs text-gray-600">
                  <summary className="cursor-pointer">Комментарий к упражнению</summary>
                  <p data-no-translate className="mt-1 whitespace-pre-wrap break-words">{item.notes}</p>
                </details>}
              </div>
            </div>
          );
        })
      ) : (
        <div className="py-8 text-center">
          <Dumbbell className="mx-auto h-6 w-6 text-gray-300" />
          <p className="mt-2 text-sm text-gray-400">В тренировке нет упражнений</p>
        </div>
      )}
    </HoldPreviewShell>
  );
}
