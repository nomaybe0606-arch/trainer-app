import { useCallback, useEffect, useId, useRef, useState, type HTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { LONG_PRESS_DELAY_MS } from '../lib/interactionTimings';
import { fullSwipeThreshold, lockSwipeAxis, resolveSwipeRelease, type SwipeAxis } from '../lib/swipeGesture';

type HoldProps = Pick<HTMLAttributes<HTMLDivElement>,
  'onPointerDown' | 'onPointerMove' | 'onPointerCancel' | 'onContextMenu' | 'onClick'>;

interface Props {
  children: ReactNode;
  onDelete?: () => void | boolean | Promise<void | boolean>;
  /** The callback opens a confirmation dialog instead of deleting the record. */
  requestOnly?: boolean;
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
export default function SwipeActionSurface({ children, onDelete, deleteLabel = 'Удалить', holdProps, disabled, selected, revealOnly = false, requestOnly = false }: Props) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const foregroundRef = useRef<HTMLDivElement>(null);
  const deletingRef = useRef(false);
  const mounted = useRef(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [fullReady, setFullReady] = useState(false);
  const fullReadyRef = useRef(false);
  const updateFullReady = useCallback((value: boolean) => {
    if (fullReadyRef.current === value) return;
    fullReadyRef.current = value;
    setFullReady(value);
  }, []);
  const settleTimer = useRef<number | null>(null);
  const tracking = useRef<{
    pointerId: number; startX: number; startY: number; startOffset: number;
    startedAt: number; axis: SwipeAxis; width: number;
  } | null>(null);
  const offsetRef = useRef(0);
  const moveTo = useCallback((value: number) => {
    offsetRef.current = value;
    // Every delete surface shares the same motion. revealOnly controls only
    // what releasing a full swipe does, independently of the animation.
    const shell = root.current;
    if (!shell) return;
    const progress = Math.min(1, Math.abs(value) / ACTION_WIDTH);
    const distance = Math.min(1, Math.abs(value) / Math.max(1, shell.clientWidth));
    shell.style.setProperty('--cf-swipe-scale', String(1 - distance * .065));
    shell.style.setProperty('--cf-swipe-opacity', String(1 - distance * .55));
    shell.style.setProperty('--cf-swipe-dim', String(distance * .12));
    shell.style.setProperty('--cf-swipe-offset', `${value}px`);
    shell.style.setProperty('--cf-swipe-action-x', `${(1 - progress) * 26}px`);
    shell.style.setProperty('--cf-swipe-action-scale', String(.78 + .22 * progress));
    shell.style.setProperty('--cf-swipe-action-opacity', String(progress));
    shell.dataset.revealed = String(value < 0);
    const foreground = foregroundRef.current;
    if (foreground) foreground.dataset.swiping = String(value !== 0 || shell.dataset.dragging === 'true');
  }, []);

  const changeDragging = (value: boolean) => {
    const shell = root.current;
    if (!shell) return;
    shell.dataset.dragging = String(value);
    const foreground = foregroundRef.current;
    if (foreground) foreground.dataset.swiping = String(value || offsetRef.current !== 0);
  };

  const close = useCallback(() => {
    if (deletingRef.current) return;
    updateFullReady(false);
    moveTo(0);
  }, [moveTo, updateFullReady]);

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

  const requestDeletion = () => {
    if (deletingRef.current || disabled || !onDelete) return;
    setDeleteError(false);
    if (requestOnly || revealOnly) {
      updateFullReady(false);
      // Confirmation is owned by the caller. Keep the action exposed while it
      // opens, without claiming that the underlying record has been removed.
      void Promise.resolve().then(onDelete).catch(() => {
        if (mounted.current) setDeleteError(true);
      });
      return;
    }
    const shell = root.current;
    if (!shell) return;
    deletingRef.current = true;
    setDeleting(true);
    changeDragging(false);
    shell.style.height = `${shell.getBoundingClientRect().height}px`;
    void shell.offsetHeight;
    shell.dataset.removing = 'true';
    if (foregroundRef.current) foregroundRef.current.inert = true;
    moveTo(-(shell.clientWidth + 32));
    updateFullReady(false);
    shell.style.height = '0px';
    shell.style.marginBlockStart = '0px';
    shell.style.marginBlockEnd = '0px';
    const restore = (error: boolean) => {
      if (!mounted.current) return;
      deletingRef.current = false;
      setDeleting(false);
      setDeleteError(error);
      delete shell.dataset.removing;
      shell.style.height = '';
      shell.style.marginBlockStart = '';
      shell.style.marginBlockEnd = '';
      if (foregroundRef.current) foregroundRef.current.inert = false;
      close();
    };
    // Finish the exit before invoking a synchronous parent removal, otherwise
    // React unmounts the card before any visible exit frame can be rendered.
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200;
    settleTimer.current = window.setTimeout(() => {
      settleTimer.current = null;
      if (!mounted.current) return;
      try {
        Promise.resolve(onDelete()).then(result => {
          if (result === false) restore(false);
        }, () => restore(true));
      } catch {
        restore(true);
      }
    }, delay);
  };

  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (deletingRef.current) return;
    holdProps?.onPointerDown?.(event);
    if (disabled || !onDelete || event.pointerType === 'mouse' || event.button !== 0) return;
    if (event.isPrimary === false || tracking.current) return;
    if ((event.target as HTMLElement).closest('[data-no-swipe]')) return;
    tracking.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startOffset: typeof DOMMatrixReadOnly === 'undefined' ? offsetRef.current
        : new DOMMatrixReadOnly(getComputedStyle(event.currentTarget).transform).m41,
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
    const width = gesture.width;
    const nextOffset = Math.max(-width, Math.min(0, gesture.startOffset + deltaX));
    moveTo(nextOffset);
    updateFullReady(!revealOnly && Math.abs(nextOffset) >= fullSwipeThreshold(width));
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
        if (requestOnly) moveTo(-ACTION_WIDTH);
        requestDeletion();
      } else if (result === 'open' || result === 'delete') {
        moveTo(-ACTION_WIDTH);
        updateFullReady(false);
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
    if (tracking.current.axis === 'horizontal') suppressClickFromCompletedSwipe();
    tracking.current = null;
    changeDragging(false);
    close();
  };

  return <div ref={root} className={`cf-swipe-shell ${selected ? 'cf-selectable-selected' : ''}`}
    data-animated-reveal data-full-ready={fullReady} aria-busy={deleting || undefined}>
    {onDelete && <button type="button" disabled={disabled || deleting} className="cf-swipe-delete" aria-label={deleteLabel}
      onFocus={() => {
        if (deletingRef.current) return;
        moveTo(-ACTION_WIDTH);
        document.dispatchEvent(new CustomEvent<string>(OPEN_EVENT, { detail: id }));
      }}
      onClick={requestDeletion}>
      <span className="cf-swipe-delete-pill"><Trash2 className="h-4 w-4" /><span>{fullReady ? 'Отпустите' : deleteLabel}</span></span>
    </button>}
    <div
      {...holdProps}
      ref={foregroundRef}
      className="cf-swipe-foreground pressable"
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
    {deleteError && <p role="alert" className="px-3 py-2 text-sm text-red-600">Не удалось подтвердить удаление. Проверьте подключение.</p>}
  </div>;
}
