import { Trash2 } from 'lucide-react';
import { useRef, useState, type PointerEvent, type ReactNode, type TouchEvent } from 'react';

interface Props {
  children: ReactNode;
  onDelete: () => void | Promise<void>;
  onMove: (direction: 'up' | 'down') => void | Promise<void>;
  canMoveUp: boolean;
  canMoveDown: boolean;
  deleteLabel?: string;
}

const SWIPE_OPEN = -72;
const SWIPE_TRIGGER = -46;
const DRAG_STEP = 54;

export default function SwipeSortableItem({ children, onDelete, onMove, canMoveUp, canMoveDown, deleteLabel = 'Удалить упражнение' }: Props) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef({ x: 0, y: 0 });
  const lastDragY = useRef(0);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moved = useRef(false);
  const dragActive = useRef(false);

  const clearLongPress = () => {
    if (longPress.current) clearTimeout(longPress.current);
    longPress.current = null;
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY };
    lastDragY.current = touch.clientY;
    moved.current = false;
    clearLongPress();
    longPress.current = setTimeout(() => {
      setOffset(0);
      dragActive.current = true;
      setDragging(true);
      navigator.vibrate?.(25);
    }, 420);
  };

  const handleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    const dx = touch.clientX - start.current.x;
    const dy = touch.clientY - start.current.y;

    if (dragActive.current) {
      event.preventDefault();
      const dragDelta = touch.clientY - lastDragY.current;
      if (dragDelta <= -DRAG_STEP && canMoveUp) {
        void onMove('up');
        lastDragY.current = touch.clientY;
        moved.current = true;
      } else if (dragDelta >= DRAG_STEP && canMoveDown) {
        void onMove('down');
        lastDragY.current = touch.clientY;
        moved.current = true;
      }
      return;
    }

    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
      clearLongPress();
      return;
    }

    if (dx < 0 && Math.abs(dx) > Math.abs(dy)) {
      clearLongPress();
      event.preventDefault();
      moved.current = true;
      setOffset(Math.max(-88, dx));
    } else if (dx > 0 && offset < 0) {
      event.preventDefault();
      setOffset(Math.min(0, SWIPE_OPEN + dx));
    }
  };

  const finishGesture = () => {
    clearLongPress();
    if (!dragging) setOffset(current => current <= SWIPE_TRIGGER ? SWIPE_OPEN : 0);
    dragActive.current = false;
    setDragging(false);
    window.setTimeout(() => { moved.current = false; }, 0);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    start.current = { x: event.clientX, y: event.clientY };
    lastDragY.current = event.clientY;
    const target = event.currentTarget;
    moved.current = false;
    clearLongPress();
    longPress.current = setTimeout(() => {
      dragActive.current = true;
      setDragging(true);
      target.setPointerCapture(event.pointerId);
    }, 420);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    if (!dragActive.current) {
      if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 8) clearLongPress();
      return;
    }
    const delta = event.clientY - lastDragY.current;
    if (delta <= -DRAG_STEP && canMoveUp) {
      void onMove('up');
      lastDragY.current = event.clientY;
      moved.current = true;
    } else if (delta >= DRAG_STEP && canMoveDown) {
      void onMove('down');
      lastDragY.current = event.clientY;
      moved.current = true;
    }
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    finishGesture();
  };

  return (
    <div className={`relative overflow-hidden rounded-xl ${dragging ? 'z-20 ring-2 ring-primary-300 shadow-lg' : ''}`}>
      <button
        type="button"
        onClick={() => void onDelete()}
        aria-label={deleteLabel}
        className="absolute inset-y-0 right-0 flex w-[72px] items-center justify-center bg-red-500 text-white active:bg-red-600"
      >
        <Trash2 className="h-5 w-5" />
      </button>
      <div
        className={`relative bg-white ${dragging ? 'scale-[1.01]' : 'transition-transform duration-200'}`}
        style={{ transform: `translateX(${offset}px)` }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishGesture}
        onTouchCancel={finishGesture}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onClickCapture={event => {
          if (moved.current || offset < 0) {
            event.preventDefault();
            event.stopPropagation();
            if (offset < 0 && !moved.current) setOffset(0);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
