import { useRef, useState, type HTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { LONG_PRESS_DELAY_MS } from '../lib/interactionTimings';

type HoldProps = Pick<HTMLAttributes<HTMLDivElement>,
  'onPointerDown' | 'onPointerMove' | 'onPointerCancel' | 'onContextMenu' | 'onClick'>;

interface Props {
  children: ReactNode;
  onDelete?: () => void;
  deleteLabel?: string;
  holdProps?: HoldProps;
  disabled?: boolean;
  selected?: boolean;
}

const ACTION_WIDTH = 84;
const OPEN_THRESHOLD = 52;

/** Touch follows the finger. Release reveals one action; deletion still needs an explicit tap. */
export default function SwipeActionSurface({ children, onDelete, deleteLabel = 'Удалить', holdProps, disabled, selected }: Props) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const tracking = useRef<{ pointerId: number; x: number; y: number; startedAt: number; swiping: boolean } | null>(null);
  const suppressClick = useRef(false);
  const offsetRef = useRef(0);
  const moveTo = (value: number) => { offsetRef.current = value; setOffset(value); };

  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    holdProps?.onPointerDown?.(event);
    if (disabled || !onDelete || event.pointerType === 'mouse' || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('[data-no-swipe]')) return;
    tracking.current = { pointerId: event.pointerId, x: event.clientX - offset, y: event.clientY, startedAt: performance.now(), swiping: false };
  };
  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    holdProps?.onPointerMove?.(event);
    const gesture = tracking.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (!gesture.swiping && performance.now() - gesture.startedAt >= LONG_PRESS_DELAY_MS) {
      tracking.current = null;
      return;
    }
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.swiping && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
      tracking.current = null;
      return;
    }
    if (dx < -8 || (offset < 0 && dx < 8)) {
      gesture.swiping = true;
      setDragging(true);
      moveTo(Math.max(-ACTION_WIDTH, Math.min(0, dx)));
      if (event.cancelable) event.preventDefault();
    }
  };
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = tracking.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (gesture.swiping) {
      suppressClick.current = true;
      moveTo(offsetRef.current <= -OPEN_THRESHOLD ? -ACTION_WIDTH : 0);
    }
    tracking.current = null;
    setDragging(false);
  };
  const cancel = (event: PointerEvent<HTMLDivElement>) => {
    holdProps?.onPointerCancel?.(event);
    if (tracking.current?.pointerId !== event.pointerId) return;
    tracking.current = null;
    setDragging(false);
    moveTo(0);
  };

  return <div className={`cf-swipe-shell ${selected ? 'cf-selectable-selected' : ''}`}>
    {onDelete && <button type="button" className="cf-swipe-delete" aria-label={deleteLabel}
      onFocus={() => moveTo(-ACTION_WIDTH)} onClick={() => { moveTo(0); onDelete(); }}>
      <Trash2 className="h-4 w-4" /><span>{deleteLabel}</span>
    </button>}
    <div
      {...holdProps}
      className="cf-swipe-foreground pressable"
      data-swiping={dragging || offset !== 0}
      style={{ transform: `translate3d(${offset}px,0,0)`, transition: dragging ? 'none' : undefined }}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={event => { finish(event); }}
      onPointerCancel={cancel}
      onClickCapture={event => {
        if (suppressClick.current) {
          suppressClick.current = false;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (offset < 0) {
          moveTo(0);
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onClick={event => {
        holdProps?.onClick?.(event);
      }}
    >{children}</div>
  </div>;
}
