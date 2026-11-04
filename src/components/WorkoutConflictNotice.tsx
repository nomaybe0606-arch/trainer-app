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
  onRetry: () => Promise<boolean>;
  onServer: (detail: WorkoutDetail) => Promise<void>;
  onReviewed?: (detail: WorkoutDetail) => Promise<void>;
}

export default function WorkoutConflictNotice({ session, local, failed = false, saving = false, durable = true, onRetry, onServer, onReviewed }: Props) {
  const [review, setReview] = useState<WorkoutDetail | null>(null);
  const [working, setBusy] = useState(false);
  const busy = working || saving;
  const [error, setError] = useState('');
  if (durable && !failed && !session.conflict && !session.pending?.outcome) return null;

  const retry = async () => {
    setBusy(true);
    setError('');
    try {
      if (!await onRetry()) setError('Не удалось сохранить изменения. Они остаются на этом экране. Попробуйте ещё раз.');
    } catch {
      setError('Не удалось сохранить изменения. Они остаются на этом экране. Попробуйте ещё раз.');
    } finally { setBusy(false); }
  };

  const inspect = async () => {
    if (!session.workoutId) return;
    setBusy(true);
    setError('');
    try { setReview(await readWorkoutEditSnapshot(session.workoutId)); }
    catch { setError('Не удалось загрузить сохранённую тренировку. Ваши изменения остаются здесь.'); }
    finally { setBusy(false); }
  };

  const apply = async (action: (detail: WorkoutDetail) => Promise<void>) => {
    if (!review) return;
    setBusy(true);
    setError('');
    try { await action(review); setReview(null); }
    catch { setError('Не удалось сохранить выбранные изменения. Они остаются на этом экране. Попробуйте ещё раз.'); }
    finally { setBusy(false); }
  };

  return <>
    <aside role="alert" className="mx-4 mt-3 rounded-xl border border-amber-100 bg-amber-50 p-3 text-xs text-amber-700">
      <p>{!durable ? 'Не удалось сохранить копию на устройстве. Скачайте тренировку перед закрытием экрана.'
        : session.conflict ? 'Сохранённая тренировка отличается от ваших изменений. Выберите, какие значения оставить.'
        : 'Сохранение не подтверждено. Ваши изменения остаются на этом устройстве.'}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {!session.conflict && <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => void retry()}>{busy ? 'Сохраняем…' : 'Повторить сохранение'}</button>}
        {session.workoutId && <button type="button" className="btn-ghost text-xs" disabled={busy} onClick={() => void inspect()}>Посмотреть изменения</button>}
        <button type="button" className="btn-ghost text-xs" onClick={() => downloadWorkoutDraft(local)}>Скачать тренировку</button>
      </div>
      {error && <p className="mt-2" role="status">{error}</p>}
    </aside>
    {review && <BottomSheet title="Изменения тренировки" onClose={() => { if (!busy) setReview(null); }}>
      <p className="mb-3 text-sm text-gray-700">Сравните ваши значения с сохранёнными. При выборе другой версии копия текущих правок останется на устройстве.</p>
      <div className="space-y-2">{workoutConflictDifferences(local, review).map((diff, index) => <div key={index} className="rounded-lg bg-gray-50 p-3 text-xs text-gray-700">
        <strong>{diff.label}</strong><div>Ваши значения — {diff.local}</div><div>Сохранено — {diff.server}</div>
      </div>)}</div>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-4 flex flex-col gap-2">
        {onReviewed && sameWorkoutStructure(local, review) && <button type="button" className="btn-primary text-xs" disabled={busy} onClick={() => void apply(onReviewed)}>{busy ? 'Сохраняем…' : 'Сохранить мои изменения'}</button>}
        <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => void apply(onServer)}>Открыть сохранённую версию</button>
        <button type="button" className="btn-ghost text-xs" disabled={busy} onClick={() => setReview(null)}>Вернуться к тренировке</button>
      </div>
    </BottomSheet>}
  </>;
}
