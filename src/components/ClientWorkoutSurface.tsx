import type { ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import SwipeActionSurface from './SwipeActionSurface';

/** A swipe only reveals the action. The parent owns confirmation and deletion. */
export default function ClientWorkoutSurface({ children, onDelete, disabled }: {
  children: ReactNode; onDelete: () => void; disabled?: boolean;
}) {
  return <SwipeActionSurface revealOnly onDelete={onDelete} disabled={disabled}>
    <div className="flex items-center">
      <div className="min-w-0 flex-1">{children}</div>
      <button type="button" data-no-swipe disabled={disabled} onClick={onDelete}
        className="btn-ghost shrink-0 text-red-500" aria-label="Удалить тренировку">
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  </SwipeActionSurface>;
}
