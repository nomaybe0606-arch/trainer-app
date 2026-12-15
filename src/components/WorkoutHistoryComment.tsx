export default function WorkoutHistoryComment({ notes }: { notes?: string | null }) {
  if (!notes?.trim()) return null;
  return <details className="mt-2 border-l-2 border-primary-200 pl-2.5 text-xs text-gray-600">
    <summary className="cursor-pointer font-medium">Комментарий к тренировке</summary>
    <p data-no-translate className="mt-1 whitespace-pre-wrap break-words">{notes}</p>
  </details>;
}
