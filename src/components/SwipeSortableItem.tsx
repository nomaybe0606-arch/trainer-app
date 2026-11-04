import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type TouchEvent } from 'react';
import { triggerLightHaptic } from '../lib/haptics';
import { useGestureClickGuard } from '../lib/useGestureClickGuard';

interface Props {
  children: ReactNode;
  onMove: (direction: 'up' | 'down') => void | Promise<void>;
  onDragEnd?: () => void | Promise<void>;
}

const LONG_PRESS_DELAY = 180;
const EDGE_ZONE = 90;

export default function SwipeSortableItem({ children, onMove, onDragEnd }: Props) {
  const { suppressNextClick } = useGestureClickGuard();
  const [dragging, setDragging] = useState(false);
  const [dragStyle, setDragStyle] = useState<CSSProperties>({});
  const itemRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const grabOffset = useRef(0);
  const itemHeight = useRef(0);
  const start = useRef({ x: 0, y: 0 });
  const pointerY = useRef<number | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragActive = useRef(false);
  const moved = useRef(false);
  const autoScrollFrame = useRef<number | null>(null);
  const reorderLocked = useRef(false);
  const dragDirection = useRef<'up' | 'down' | null>(null);
  const lastReorder = useRef<{ y: number; direction: 'up' | 'down' } | null>(null);
  const capturedPointerId = useRef<number | null>(null);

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
      dragDirection.current = speed > 0 ? 'down' : 'up';
      window.scrollBy(0, speed);
      tryReorder(y);
    }
    autoScrollFrame.current = requestAnimationFrame(runAutoScroll);
  };

  const startDragging = () => {
    const rect = itemRef.current?.getBoundingClientRect();
    if (!rect || pointerY.current == null) return;
    grabOffset.current = pointerY.current - rect.top;
    dragDirection.current = null;
    lastReorder.current = null;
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
    triggerLightHaptic();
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

  const tryReorder = (clientY: number) => {
    if (reorderLocked.current) return;
    const container = containerRef.current;
    const parent = container?.parentElement;
    if (!container || !parent) return;

    const items = Array.from(parent.children).filter(
      element => element instanceof HTMLElement && element.dataset.sortableItem === 'true',
    ) as HTMLElement[];
    const index = items.indexOf(container);
    if (index < 0) return;

    const directionOfTravel = dragDirection.current;
    if (!directionOfTravel) return;
    const last = lastReorder.current;
    if (last && last.direction !== directionOfTravel && Math.abs(clientY - last.y) < 8) return;
    const draggedTop = clientY - grabOffset.current;
    const draggedBottom = draggedTop + itemHeight.current;
    const previous = items[index - 1];
    const next = items[index + 1];
    let direction: 'up' | 'down' | null = null;

    if (directionOfTravel === 'down' && next) {
      const rect = next.getBoundingClientRect();
      if (draggedBottom >= rect.top + rect.height / 2) direction = 'down';
    }
    if (directionOfTravel === 'up' && previous) {
      const rect = previous.getBoundingClientRect();
      if (draggedTop <= rect.top + rect.height / 2) direction = 'up';
    }
    if (!direction) return;

    reorderLocked.current = true;
    moved.current = true;
    lastReorder.current = { y: clientY, direction };
    void onMove(direction);
    requestAnimationFrame(() => requestAnimationFrame(() => { reorderLocked.current = false; }));
  };

  const moveDraggedItem = (clientY: number) => {
    if (pointerY.current !== null && clientY !== pointerY.current) {
      dragDirection.current = clientY > pointerY.current ? 'down' : 'up';
    }
    pointerY.current = clientY;
    setDragStyle(current => ({ ...current, top: clientY - grabOffset.current }));
    tryReorder(clientY);
  };

  const finishGesture = () => {
    clearLongPress();
    const capturedId = capturedPointerId.current;
    const container = containerRef.current;
    if (capturedId != null && container?.hasPointerCapture(capturedId)) {
      container.releasePointerCapture(capturedId);
    }
    capturedPointerId.current = null;
    const completedDrag = dragActive.current;
    dragActive.current = false;
    stopAutoScroll();
    setDragStyle({});
    reorderLocked.current = false;
    setDragging(false);
    if (completedDrag) {
      suppressNextClick();
      if (moved.current) void onDragEnd?.();
    }
    window.setTimeout(() => { moved.current = false; }, 0);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (!(event.target as HTMLElement).closest('[data-drag-handle]')) return;
    const touch = event.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY };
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
    pointerY.current = event.clientY;
    moved.current = false;
    const target = event.currentTarget;
    clearLongPress();
    longPress.current = setTimeout(() => {
      target.setPointerCapture(event.pointerId);
      capturedPointerId.current = event.pointerId;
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
      ref={containerRef}
      data-sortable-item="true"
      data-interactive-gesture
      className="pressable-none relative rounded-xl"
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
