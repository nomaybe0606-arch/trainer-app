import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type TouchEvent } from 'react';

interface Props {
  children: ReactNode;
  onMove: (direction: 'up' | 'down') => void | Promise<void>;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

const DRAG_STEP = 25;
const LONG_PRESS_DELAY = 180;
const EDGE_ZONE = 90;

export default function SwipeSortableItem({ children, onMove, canMoveUp, canMoveDown }: Props) {
  const [dragging, setDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const start = useRef({ x: 0, y: 0 });
  const lastDragY = useRef(0);
  const pointerY = useRef<number | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragActive = useRef(false);
  const moved = useRef(false);
  const autoScrollFrame = useRef<number | null>(null);

  const clearLongPress = () => {
    if (longPress.current) clearTimeout(longPress.current);
    longPress.current = null;
  };

  const stopAutoScroll = () => {
    if (autoScrollFrame.current != null) cancelAnimationFrame(autoScrollFrame.current);
    autoScrollFrame.current = null;
    pointerY.current = null;
  };

  const runAutoScroll = () => {
    if (!dragActive.current || pointerY.current == null) return;
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const y = pointerY.current;
    let speed = 0;

    if (y < top + EDGE_ZONE) speed = -Math.max(4, (top + EDGE_ZONE - y) / 5);
    if (y > bottom - EDGE_ZONE) speed = Math.max(4, (y - (bottom - EDGE_ZONE)) / 5);
    if (speed !== 0) window.scrollBy(0, speed);
    autoScrollFrame.current = requestAnimationFrame(runAutoScroll);
  };

  const startDragging = () => {
    dragActive.current = true;
    setDragging(true);
    navigator.vibrate?.(25);
    autoScrollFrame.current = requestAnimationFrame(runAutoScroll);
  };

  useEffect(() => {
    if (!dragging) return;
    const preventNativeScroll = (event: globalThis.TouchEvent) => event.preventDefault();
    document.addEventListener('touchmove', preventNativeScroll, { passive: false });
    return () => document.removeEventListener('touchmove', preventNativeScroll);
  }, [dragging]);

  useEffect(() => () => {
    clearLongPress();
    stopAutoScroll();
  }, []);

  const moveDraggedItem = (clientY: number) => {
    pointerY.current = clientY;
    const delta = clientY - lastDragY.current;
    setDragOffset(Math.max(-DRAG_STEP, Math.min(DRAG_STEP, delta)));
    if (delta <= -DRAG_STEP && canMoveUp) {
      void onMove('up');
      lastDragY.current = clientY;
      setDragOffset(0);
      moved.current = true;
    } else if (delta >= DRAG_STEP && canMoveDown) {
      void onMove('down');
      lastDragY.current = clientY;
      setDragOffset(0);
      moved.current = true;
    }
  };

  const finishGesture = () => {
    clearLongPress();
    dragActive.current = false;
    stopAutoScroll();
    setDragOffset(0);
    setDragging(false);
    window.setTimeout(() => { moved.current = false; }, 0);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('input, textarea, select, button, a')) return;
    const touch = event.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY };
    lastDragY.current = touch.clientY;
    pointerY.current = touch.clientY;
    moved.current = false;
    clearLongPress();
    longPress.current = setTimeout(startDragging, LONG_PRESS_DELAY);
  };

  const handleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (dragActive.current) {
      event.preventDefault();
      moveDraggedItem(touch.clientY);
      return;
    }
    if (Math.hypot(touch.clientX - start.current.x, touch.clientY - start.current.y) > 10) clearLongPress();
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('input, textarea, select, button, a')) return;
    start.current = { x: event.clientX, y: event.clientY };
    lastDragY.current = event.clientY;
    pointerY.current = event.clientY;
    moved.current = false;
    const target = event.currentTarget;
    clearLongPress();
    longPress.current = setTimeout(() => {
      target.setPointerCapture(event.pointerId);
      startDragging();
    }, LONG_PRESS_DELAY);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    if (dragActive.current) {
      event.preventDefault();
      moveDraggedItem(event.clientY);
      return;
    }
    if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 8) clearLongPress();
  };

  return (
    <div
      className={`relative rounded-xl select-none [-webkit-touch-callout:none] [&_input]:select-text [&_textarea]:select-text ${dragging ? 'z-20 scale-[1.01] ring-2 ring-primary-300 shadow-lg' : 'transition-transform duration-150 ease-out'}`}
      style={{ transform: `translateY(${dragOffset}px)` }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={finishGesture}
      onTouchCancel={finishGesture}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={event => event.pointerType === 'mouse' && finishGesture()}
      onPointerCancel={event => event.pointerType === 'mouse' && finishGesture()}
      onClickCapture={event => {
        if (moved.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      {children}
    </div>
  );
}
