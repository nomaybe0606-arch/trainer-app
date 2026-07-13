import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type TouchEvent } from 'react';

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
  const [dragStyle, setDragStyle] = useState<CSSProperties>({});
  const itemRef = useRef<HTMLDivElement>(null);
  const grabOffset = useRef(0);
  const itemHeight = useRef(0);
  const start = useRef({ x: 0, y: 0 });
  const lastDragY = useRef(0);
  const pointerY = useRef<number | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragActive = useRef(false);
  const moved = useRef(false);
  const autoScrollFrame = useRef<number | null>(null);
  const lastAutoMove = useRef(0);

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
    if (speed !== 0) {
      window.scrollBy(0, speed);
      const now = performance.now();
      if (now - lastAutoMove.current > 180) {
        if (speed < 0 && canMoveUp) void onMove('up');
        if (speed > 0 && canMoveDown) void onMove('down');
        lastAutoMove.current = now;
        moved.current = true;
      }
    }
    autoScrollFrame.current = requestAnimationFrame(runAutoScroll);
  };

  const startDragging = () => {
    const rect = itemRef.current?.getBoundingClientRect();
    if (!rect || pointerY.current == null) return;
    grabOffset.current = pointerY.current - rect.top;
    lastAutoMove.current = performance.now();
    itemHeight.current = rect.height;
    setDragStyle({
      position: 'fixed',
      top: rect.top,
      left: rect.left,
      width: rect.width,
      zIndex: 80,
    });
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
    setDragStyle(current => ({ ...current, top: clientY - grabOffset.current }));
    if (delta <= -DRAG_STEP && canMoveUp) {
      void onMove('up');
      lastDragY.current = clientY;
      moved.current = true;
    } else if (delta >= DRAG_STEP && canMoveDown) {
      void onMove('down');
      lastDragY.current = clientY;
      moved.current = true;
    }
  };

  const finishGesture = () => {
    clearLongPress();
    dragActive.current = false;
    stopAutoScroll();
    setDragStyle({});
    setDragging(false);
    window.setTimeout(() => { moved.current = false; }, 0);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (!(event.target as HTMLElement).closest('[data-drag-handle]')) return;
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
    if (!(event.target as HTMLElement).closest('[data-drag-handle]')) return;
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
      className="relative rounded-xl"
      style={dragging ? { height: itemHeight.current } : undefined}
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
      <div
        ref={itemRef}
        className={`rounded-xl select-none [-webkit-touch-callout:none] [&_input]:select-text [&_textarea]:select-text ${dragging ? 'scale-[1.01] ring-2 ring-primary-300 shadow-lg' : 'transition-[box-shadow,transform] duration-150 ease-out'}`}
        style={dragStyle}
      >
        {children}
      </div>
    </div>
  );
}
