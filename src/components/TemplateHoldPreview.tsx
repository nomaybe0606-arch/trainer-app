import Dumbbell from './CoachModeDumbbellIcon';

import type { TemplatePreviewState } from '../lib/useTemplateHoldPreview';
import HoldPreviewShell from './HoldPreviewShell';
import { formatPerformance } from '../lib/exerciseMeasurements';

export default function TemplateHoldPreview({ preview }: { preview: TemplatePreviewState | null }) {
  if (!preview) return null;

  return (
    <HoldPreviewShell title={preview.template.name} subtitle={preview.template.description}>
          {preview.loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600" />
            </div>
          ) : preview.exercises.length > 0 ? (
            preview.exercises.map((item, index) => (
              <div key={item.id} className="flex items-center gap-3 rounded-xl px-2.5 py-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
                  <Dumbbell className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-gray-800">{item.exercise?.name ?? `Упражнение ${index + 1}`}</p>
                  <p className="mt-0.5 text-[11px] text-gray-400">
                    {item.exercise?.muscle_group ? `${item.exercise.muscle_group} · ` : ''}{item.target_sets}×{formatPerformance(item.target_weight,item.target_reps,item.target_duration_seconds,item.weight_unit,item.measurement_type)}{item.target_rpe ? ` · RPE ${item.target_rpe}` : ''}
                  </p>
                </div>
              </div>
            ))
          ) : (
            <div className="py-8 text-center">
              <Dumbbell className="mx-auto h-6 w-6 text-gray-300" />
              <p className="mt-2 text-sm text-gray-400">В шаблоне пока нет упражнений</p>
            </div>
          )}
    </HoldPreviewShell>
  );
}
