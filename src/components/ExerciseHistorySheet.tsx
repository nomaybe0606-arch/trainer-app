import { useInfiniteQuery } from '@tanstack/react-query';
import { loadExerciseHistory } from '../lib/exerciseHistoryService';
import { getTrainerId } from '../lib/supabase';
import BottomSheet from './BottomSheet';
import PerformanceTrend from './PerformanceTrend';

export default function ExerciseHistorySheet({ clientId, exerciseId, name, workoutId, onClose }: {
  clientId: string; exerciseId: string; name: string; workoutId: string; onClose: () => void;
}) {
  const history = useInfiniteQuery({
    queryKey: ['exercise-history-pages', getTrainerId(), clientId, exerciseId, workoutId],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => loadExerciseHistory({ clientId, exerciseId, excludeWorkoutId: workoutId, page: pageParam }),
    getNextPageParam: page => page.nextPage ?? undefined,
    staleTime: 60_000,
    retry: false,
  });
  const items = history.data?.pages.flatMap(page => page.items) ?? [];
  return <BottomSheet title={name} eyebrow="История упражнения · только завершённые тренировки" onClose={onClose} tall>
    {history.isPending && <p className="py-4 text-sm text-gray-500">Загружаем историю…</p>}
    <PerformanceTrend label="Вес последнего подхода · загруженная история" unit="кг"
      points={[...items].reverse().map(item => ({ date: item.date ?? 'Без даты', value: item.lastWeight, detail: `${item.lastReps} повт.` }))} />
    <ol className="divide-y divide-gray-100">
      {items.map((item, index) => <li key={`${item.date}-${index}`} className="py-4">
        <p className="flex justify-between gap-2 text-sm font-medium text-gray-900"><span>{item.workoutName}</span><span className="text-xs text-gray-500">{item.date}</span></p>
        <p className="mt-1 text-sm text-gray-700">{item.lastWeight} кг × {item.lastReps} · {item.setCount} подх.</p>
        {item.notes && <p className="mt-1 text-xs text-gray-500" data-no-translate>{item.notes}</p>}
      </li>)}
    </ol>
    {!history.isPending && !history.isError && items.length === 0 && <p className="py-4 text-sm text-gray-500">Завершённых выполнений этого упражнения пока нет.</p>}
    {history.isError && <div role="alert" className="py-3 text-sm text-gray-500">История временно недоступна.
      <button type="button" className="btn-ghost ml-2" onClick={() => history.isFetchNextPageError ? void history.fetchNextPage() : void history.refetch()}>Повторить</button>
    </div>}
    {history.hasNextPage && <button type="button" disabled={history.isFetching} className="btn-secondary w-full mt-3" onClick={() => void history.fetchNextPage()}>{history.isFetching ? 'Загружаем…' : 'Показать ещё'}</button>}
  </BottomSheet>;
}
