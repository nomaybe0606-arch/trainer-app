import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import type { ExerciseGroupMetadata } from '../lib/exerciseGroups';
import SwipeSortableItem from './SwipeSortableItem';
import { compositionBlocks } from '../lib/exercisePresentation';

export default function ExerciseComposition<T extends ExerciseGroupMetadata>({ rows, rowKey, renderRow, onMove, onDragEnd, expandedKey }: {
  rows: T[]; rowKey: (row: T) => string; renderRow: (row: T) => ReactNode;
  onMove: (row: T, direction: 'up' | 'down') => void | Promise<void>;
  onDragEnd?: () => void | Promise<void>; expandedKey?: string | null;
}) {
  const blocks = compositionBlocks(rows, rowKey);
  return <>{blocks.map((block, index) => {
    const first = block.rows[0];
    const slots = new Set(block.rows.map(row => row.groupSlotId ?? rowKey(row))).size;
    const grouped = Boolean(first.groupId) && slots >= 2;
    const expanded = block.rows.some(row => rowKey(row) === expandedKey);
    return <SwipeSortableItem key={block.key} onMove={direction => onMove(first, direction)} onDragEnd={onDragEnd}>
      <section className={`cf-exercise-composition ${grouped ? 'cf-exercise-composition-group' : ''}`}>
        {grouped && <div className="cf-composition-heading">
          <span>{slots === 2 ? 'Суперсет' : slots === 3 ? 'Трисет' : 'Группа'} · {slots} упражнения</span>
          <span data-drag-handle className="cf-drag-handle" aria-label="Удерживайте для перемещения группы"><GripVertical className="h-4 w-4" /></span>
        </div>}
        {block.rows.map(renderRow)}
        {expanded && <div className="cf-composition-footer">
          <span className="text-xs text-gray-500">Переместить {grouped ? 'группу' : 'упражнение'}</span>
          <button type="button" className="btn-ghost" aria-label="Переместить выше" disabled={index === 0} onClick={async () => { await onMove(first, 'up'); await onDragEnd?.(); }}><ArrowUp className="h-4 w-4" /></button>
          <button type="button" className="btn-ghost" aria-label="Переместить ниже" disabled={index === blocks.length - 1} onClick={async () => { await onMove(first, 'down'); await onDragEnd?.(); }}><ArrowDown className="h-4 w-4" /></button>
        </div>}
      </section>
    </SwipeSortableItem>;
  })}</>;
}
