import { useCallback, useEffect, useId, useRef, useState, type HTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { LONG_PRESS_DELAY_MS } from '../lib/interactionTimings';
import { fullSwipeThreshold, lockSwipeAxis, resolveSwipeRelease, type SwipeAxis } from '../lib/swipeGesture';

type HoldProps = Pick<HTMLAttributes<HTMLDivElement>,
  'onPointerDown' | 'onPointerMove' | 'onPointerCancel' | 'onContextMenu' | 'onClick'>;

interface Props {
  children: ReactNode;
  onDelete?: () => void;
  deleteLabel?: string;
  holdProps?: HoldProps;
  disabled?: boolean;
  selected?: boolean;
  revealOnly?: boolean;
}

const ACTION_WIDTH = 88;
const OPEN_EVENT = 'coachflow:swipe-open';

const suppressClickFromCompletedSwipe = () => {
  let timeout = 0;
  const clear = () => {
    document.removeEventListener('click', consume, true);
    document.removeEventListener('pointerdown', clear, true);
    window.clearTimeout(timeout);
  };
  const consume = (event: MouseEvent) => {
    clear();
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  document.addEventListener('click', consume, true);
  document.addEventListener('pointerdown', clear, true);
  timeout = window.setTimeout(clear, 600);
};

/** Touch follows the finger: a partial release reveals the action, while a full swipe commits it. */
export default function SwipeActionSurface({ children, onDelete, deleteLabel = 'Удалить', holdProps, disabled, selected, revealOnly = false }: Props) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const foregroundRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [fullReady, setFullReady] = useState(false);
  const settleTimer = useRef<number | null>(null);
  const tracking = useRef<{
    pointerId: number; startX: number; startY: number; startOffset: number;
    startedAt: number; axis: SwipeAxis; width: number;
  } | null>(null);
  const offsetRef = useRef(0);
  const moveTo = useCallback((value: number) => {
    offsetRef.current = value;
    if (!revealOnly) { setOffset(value); return; }
    // Client workout gestures update compositor properties directly. Other
    // swipe surfaces retain their existing rendering and full-swipe behavior.
    const shell = root.current;
    if (!shell) return;
    const progress = Math.min(1, Math.abs(value) / ACTION_WIDTH);
    shell.style.setProperty('--cf-swipe-offset', `${value}px`);
    shell.style.setProperty('--cf-swipe-action-x', `${(1 - progress) * 26}px`);
    shell.style.setProperty('--cf-swipe-action-scale', String(.78 + .22 * progress));
    shell.style.setProperty('--cf-swipe-action-opacity', String(progress));
    shell.dataset.revealed = String(value < 0);
    const foreground = foregroundRef.current;
    if (foreground) foreground.dataset.swiping = String(value !== 0 || shell.dataset.dragging === 'true');
  }, [revealOnly]);

  const changeDragging = (value: boolean) => {
    if (!revealOnly) { setDragging(value); return; }
    const shell = root.current;
    if (!shell) return;
    shell.dataset.dragging = String(value);
    const foreground = foregroundRef.current;
    if (foreground) foreground.dataset.swiping = String(value || offsetRef.current !== 0);
  };

  const close = useCallback(() => {
    setFullReady(false);
    moveTo(0);
  }, [moveTo]);

  useEffect(() => {
    const closeOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) close();
    };
    const closeFromOutside = (event: globalThis.PointerEvent) => {
      if (offsetRef.current < 0 && !root.current?.contains(event.target as Node)) close();
    };
    document.addEventListener(OPEN_EVENT, closeOther);
    document.addEventListener('pointerdown', closeFromOutside, true);
    return () => {
      document.removeEventListener(OPEN_EVENT, closeOther);
      document.removeEventListener('pointerdown', closeFromOutside, true);
      if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    };
  }, [close, id]);

  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    holdProps?.onPointerDown?.(event);
    if (disabled || !onDelete || event.pointerType === 'mouse' || event.button !== 0) return;
    if (revealOnly && (event.isPrimary === false || tracking.current)) return;
    if ((event.target as HTMLElement).closest('[data-no-swipe]')) return;
    tracking.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startOffset: revealOnly
        ? new DOMMatrixReadOnly(getComputedStyle(event.currentTarget).transform).m41
        : offsetRef.current,
      startedAt: performance.now(),
      axis: 'pending',
      width: root.current?.clientWidth ?? window.innerWidth,
    };
  };
  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    holdProps?.onPointerMove?.(event);
    const gesture = tracking.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (gesture.axis === 'pending' && performance.now() - gesture.startedAt >= LONG_PRESS_DELAY_MS) {
      tracking.current = null;
      return;
    }
    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;
    gesture.axis = lockSwipeAxis(gesture.axis, deltaX, deltaY);
    if (gesture.axis === 'vertical') {
      tracking.current = null;
      return;
    }
    if (gesture.axis !== 'horizontal') return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
    changeDragging(true);
    const width = revealOnly ? gesture.width : root.current?.clientWidth ?? window.innerWidth;
    const nextOffset = Math.max(-width, Math.min(0, gesture.startOffset + deltaX));
    moveTo(nextOffset);
    if (!revealOnly) setFullReady(Math.abs(nextOffset) >= fullSwipeThreshold(width));
    if (event.cancelable) event.preventDefault();
  };
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = tracking.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (gesture.axis === 'horizontal') {
      suppressClickFromCompletedSwipe();
      const width = root.current?.clientWidth ?? window.innerWidth;
      const result = resolveSwipeRelease(offsetRef.current, width);
      if (result === 'delete' && !revealOnly) {
        moveTo(-width);
        setFullReady(true);
        onDelete?.();
        settleTimer.current = window.setTimeout(() => {
          settleTimer.current = null;
          close();
        }, 160);
      } else if (result === 'open' || result === 'delete') {
        moveTo(-ACTION_WIDTH);
        setFullReady(false);
        document.dispatchEvent(new CustomEvent<string>(OPEN_EVENT, { detail: id }));
      } else {
        close();
      }
    }
    tracking.current = null;
    changeDragging(false);
  };
  const cancel = (event: PointerEvent<HTMLDivElement>) => {
    holdProps?.onPointerCancel?.(event);
    if (tracking.current?.pointerId !== event.pointerId) return;
    if (revealOnly && tracking.current.axis === 'horizontal') suppressClickFromCompletedSwipe();
    tracking.current = null;
    changeDragging(false);
    close();
  };

  return <div ref={root} className={`cf-swipe-shell ${selected ? 'cf-selectable-selected' : ''}`}
    data-animated-reveal={revealOnly || undefined}
    data-revealed={revealOnly ? undefined : offset < 0} data-full-ready={fullReady}>
    {onDelete && <button type="button" disabled={disabled} className="cf-swipe-delete" aria-label={deleteLabel}
      style={revealOnly ? undefined : { width: Math.max(ACTION_WIDTH, Math.abs(offset)) }}
      onFocus={() => { moveTo(-ACTION_WIDTH); document.dispatchEvent(new CustomEvent<string>(OPEN_EVENT, { detail: id })); }}
      onClick={() => { close(); onDelete(); }}>
      <span className="cf-swipe-delete-pill"><Trash2 className="h-4 w-4" /><span>{fullReady ? 'Отпустите' : deleteLabel}</span></span>
    </button>}
    <div
      {...holdProps}
      ref={foregroundRef}
      className="cf-swipe-foreground pressable"
      data-swiping={revealOnly ? undefined : dragging || offset !== 0}
      style={revealOnly ? undefined : { transform: `translate3d(${offset}px,0,0)`, transition: dragging ? 'none' : undefined }}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={event => { finish(event); }}
      onPointerCancel={cancel}
      onClickCapture={event => {
        if (offsetRef.current < 0) {
          close();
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
