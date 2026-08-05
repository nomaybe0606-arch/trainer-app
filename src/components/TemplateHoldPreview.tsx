import { Dumbbell } from 'lucide-react';
import type { TemplatePreviewState } from '../lib/useTemplateHoldPreview';

export default function TemplateHoldPreview({ preview }: { preview: TemplatePreviewState | null }) {
  if (!preview) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center bg-black/35 p-5 backdrop-blur-[1px]">
      <div className="max-h-[72vh] w-full max-w-sm overflow-hidden rounded-2xl border border-white/30 bg-white shadow-2xl">
        <div className="border-b border-gray-100 px-4 py-3.5">
          <p className="truncate text-base font-bold text-gray-900">{preview.template.name}</p>
          {preview.template.description && <p className="mt-0.5 line-clamp-2 text-xs text-gray-400">{preview.template.description}</p>}
        </div>
        <div className="max-h-[calc(72vh-5rem)] overflow-y-auto p-2">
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
                    {item.exercise?.muscle_group ? `${item.exercise.muscle_group} · ` : ''}{item.target_sets}×{item.target_reps}{item.target_rpe ? ` · RPE ${item.target_rpe}` : ''}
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
        </div>
      </div>
    </div>
  );
}

