import { formatPerformance } from '../lib/exerciseMeasurements';
import { downloadWorkoutDraft } from '../lib/workoutDraftPresentation';
import { useState } from 'react';
import BottomSheet from './BottomSheet';
import type { WorkoutEditSession } from '../lib/workoutEditSession';
import { readWorkoutEditSnapshot } from '../lib/workoutService';
import type { WorkoutDetail } from '../lib/workoutDetail';
import type { WorkoutSaveSnapshot } from '../lib/workoutSaveConfirmation';
import { sameWorkoutStructure, workoutConflictDifferences } from '../lib/workoutConflicts';

interface Props {
  session: WorkoutEditSession;
  local: WorkoutSaveSnapshot;
  failed?: boolean;
  saving?: boolean;
  durable?: boolean;
  localRowsVisible?: boolean;
  updateRequired?: boolean;
  onExportJournal?: () => void;
  onRetry: () => Promise<boolean>;
  onServer: (detail: WorkoutDetail) => Promise<void>;
  onReviewed?: (detail: WorkoutDetail) => Promise<void>;
}

export default function WorkoutConflictNotice({ session, local, failed = false, saving = false, durable = true, localRowsVisible = false, updateRequired = false, onExportJournal, onRetry, onServer, onReviewed }: Props) {
  const [review, setReview] = useState<WorkoutDetail | null>(null);
  const [working, setBusy] = useState(false);
  const busy = working || saving;
  const [error, setError] = useState('');
  if (durable && !failed && !session.conflict && !session.pending?.outcome && !session.journalOnlyRecovery) return null;
  const retryMessage = localRowsVisible && !session.journalOnlyRecovery?'Не удалось подтвердить сохранение. Доступная копия показана в тренировке. Проверьте подключение или сверку.':'Не удалось подтвердить сохранение. Скачайте доступные данные и проверьте серверную версию.';
  const compareRows = review ? workoutConflictDifferences(local,review) : [];
  const journal = session.journalOnlyRecovery;

  const retry = async () => {
    setBusy(true);
    setError('');
    try {
      if (!await onRetry()) setError(retryMessage);
    } catch {
      setError(retryMessage);
    } finally { setBusy(false); }
  };

  const inspect = async () => {
    if (!session.workoutId) return;
    setBusy(true);
    setError('');
    try { setReview(await readWorkoutEditSnapshot(session.workoutId)); }
    catch { setError('Не удалось загрузить серверную версию. Локальные данные не были заменены.'); }
    finally { setBusy(false); }
  };

  const apply = async (action: (detail: WorkoutDetail) => Promise<void>) => {
    if (!review) return;
    setBusy(true);
    setError('');
    try { await action(review); setReview(null); }
    catch { setError(retryMessage); }
    finally { setBusy(false); }
  };

  return <>
    <aside role="alert" className="mx-4 mt-3 rounded-xl border border-amber-100 bg-amber-50 p-3 text-xs text-amber-700">
      <p>{!durable ? 'Не удалось сохранить полную копию на устройстве. Скачайте доступные данные перед закрытием экрана.'
        : updateRequired ? 'Требуется совместимое обновление CoachMode и сервера. Новая запись заблокирована; доступную копию можно скачать.'
        : journal ? session.journalRecoveryCount>1?'Найдено несколько незавершённых запросов. Автоматический выбор запрещён; скачайте запросы и сравните сохранённую версию.':'Найден незавершённый запрос. Можно проверить именно его исход без создания нового запроса.'
        : session.conflict ? 'Серверная версия отличается от черновика. Сверьте изменения перед новой записью.'
        : session.pending?.outcome==='rejected'?'Запрос отклонён. Изменения не подтверждены; проверьте причину перед повтором.'
        : session.pending?.outcome==='unknown'?'Исход предыдущего запроса неизвестен. Сначала подтвердите его; новый запрос не создаётся.'
        : !navigator.onLine?'Нет подключения. Сохранение не подтверждено.'
        : 'Сохранение не подтверждено.'}</p>
      {durable&&localRowsVisible&&!journal&&<p className="mt-1">Доступная локальная копия показана выше.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {!session.conflict && <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => void retry()}>{busy ? 'Проверяем…' : 'Повторить сохранение'}</button>}
        {session.workoutId && <button type="button" className="btn-ghost text-xs" disabled={busy} onClick={() => void inspect()}>Посмотреть изменения</button>}
        <button type="button" className="btn-ghost text-xs" onClick={() => downloadWorkoutDraft(local)}>{journal?'Скачать доступные данные':'Скачать тренировку'}</button>
        {onExportJournal && (journal||session.pending) && <button type="button" className="btn-ghost text-xs" onClick={()=>{try{onExportJournal();}catch{setError('Не удалось скачать журнал. Не закрывайте экран до сверки.');}}}>Скачать журнал запросов</button>}
      </div>
      {error && <p className="mt-2" role="status">{error}</p>}
    </aside>
    {review && <BottomSheet title="Изменения тренировки" onClose={() => { if (!busy) setReview(null); }}>
      <p className="mb-3 text-sm text-gray-700">{journal?'Показано сравнение доступных данных с серверной версией. До подтверждения незавершённого запроса нельзя заменить локальные данные.':'Сравните ваши значения с сохранёнными. При выборе другой версии копия текущих правок останется на устройстве.'}</p>
      {!compareRows.length&&<p className="rounded-lg bg-gray-50 p-3 text-xs">Различий в доступных данных не найдено. Это не подтверждает исход незавершённого запроса.</p>}
      <div className="space-y-2">{compareRows.map((diff, index) => <div key={index} className="rounded-lg bg-gray-50 p-3 text-xs text-gray-700">
        <strong>{diff.label}</strong><div>Ваши значения — {diff.local}</div><div>Сохранено — {diff.server}</div>
      </div>)}</div>
      <details className="mt-3 rounded-lg bg-gray-50 p-3 text-xs">
        <summary className="font-semibold cursor-pointer">Серверная версия (только просмотр)</summary>
        <p className="my-2">{review.name} · {review.status==='completed'?'Завершена':review.status}</p>
        {review.workout_exercises.map(ex=><div key={ex.id} className="mt-2 border-t border-gray-100 pt-2">
          <strong>{ex.exercise?.name??'Упражнение'}</strong>
          {ex.workout_exercise_sets.map(set=><p key={set.id}>{set.set_number}. {formatPerformance(set.weight==null?null:Number(set.weight),set.reps,set.duration_seconds,ex.weight_unit,ex.measurement_type)} · {set.completed?'Выполнен':'Не выполнен'}</p>)}
          {ex.notes&&<p className="whitespace-pre-wrap">{ex.notes}</p>}
        </div>)}
        {!review.workout_exercises.length&&<p>Упражнений на сервере нет.</p>}
      </details>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-4 flex flex-col gap-2">
        {!journal && session.pending?.outcome!=='unknown' && onReviewed && sameWorkoutStructure(local, review) && <button type="button" className="btn-primary text-xs" disabled={busy} onClick={() => void apply(onReviewed)}>{busy ? 'Сохраняем…' : 'Сохранить мои изменения'}</button>}
        {!journal && session.pending?.outcome!=='unknown' && <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => void apply(onServer)}>Открыть сохранённую версию</button>}
        <button type="button" className="btn-ghost text-xs" disabled={busy} onClick={() => setReview(null)}>Вернуться к тренировке</button>
      </div>
    </BottomSheet>}
  </>;
}
