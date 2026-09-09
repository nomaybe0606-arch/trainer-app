import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { triggerLightHaptic } from './haptics';
import { LONG_PRESS_DELAY_MS, LONG_PRESS_MOVE_TOLERANCE_PX } from './interactionTimings';
import { useGestureClickGuard } from './useGestureClickGuard';

export interface HoldAction {
  id: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface HoldActionMenuState {
  actions: HoldAction[];
  activeActionId: string | null;
  anchorX: number;
  anchorY: number;
  sourceRect: { top: number; right: number; bottom: number; left: number };
  closing: boolean;
}

interface BindOptions {
  actions: HoldAction[];
  onClick?: () => void;
}

const actionAtPoint = (x: number, y: number) => {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-hold-action-id]');
  return element?.dataset.holdActionId ?? null;
};

export function useHoldActionMenu() {
  const [menu, setMenu] = useState<HoldActionMenuState | null>(null);
  const menuRef = useRef<HoldActionMenuState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerId = useRef<number | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const sourceElement = useRef<HTMLElement | null>(null);
  const { beginPointerSequence, suppressClickFrom, suppressNextClick, consumeIfSuppressed } = useGestureClickGuard();

  const clearPending = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const closeMenu = useCallback(() => {
    clearPending();
    pointerId.current = null;
    menuRef.current = null;
    setMenu(current => current ? { ...current, activeActionId: null, closing: true } : null);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      setMenu(null);
      closeTimer.current = null;
    }, 90);
  }, [clearPending]);

  const chooseAction = useCallback((actionId: string) => {
    const current = menuRef.current;
    const action = current?.actions.find(item => item.id === actionId && !item.disabled);
    closeMenu();
    action?.onSelect();
  }, [closeMenu]);

  useEffect(() => {
    const handlePointerMove = (event: globalThis.PointerEvent) => {
      if (pointerId.current !== event.pointerId) return;
      const current = menuRef.current;
      if (!current) {
        if (timer.current && Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > LONG_PRESS_MOVE_TOLERANCE_PX) {
          clearPending();
        }
        return;
      }

      if (event.cancelable) event.preventDefault();
      const actionId = actionAtPoint(event.clientX, event.clientY);
      const selectableId = current.actions.some(action => action.id === actionId && !action.disabled) ? actionId : null;
      if (selectableId === current.activeActionId) return;
      const next = { ...current, activeActionId: selectableId };
      menuRef.current = next;
      setMenu(next);
    };

    const handlePointerUp = (event: globalThis.PointerEvent) => {
      if (pointerId.current !== event.pointerId) return;
      clearPending();
      const current = menuRef.current;
      if (!current) {
        pointerId.current = null;
        return;
      }
      suppressClickFrom(sourceElement.current);
      suppressNextClick();
      const actionId = actionAtPoint(event.clientX, event.clientY);
      const action = current.actions.find(item => item.id === actionId && !item.disabled);
      pointerId.current = null;
      if (action) {
        closeMenu();
        action.onSelect();
      } else {
        const next = { ...current, activeActionId: null };
        menuRef.current = next;
        setMenu(next);
      }
    };

    const handlePointerCancel = (event: globalThis.PointerEvent) => {
      if (pointerId.current !== event.pointerId) return;
      suppressClickFrom(menuRef.current ? sourceElement.current : null);
      closeMenu();
    };

    const handleScroll = () => {
      if (!menuRef.current) clearPending();
    };
    const preventHeldScroll = (event: TouchEvent) => {
      if (menuRef.current) event.preventDefault();
    };

    window.addEventListener('pointermove', handlePointerMove, { capture: true, passive: false });
    window.addEventListener('pointerup', handlePointerUp, true);
    window.addEventListener('pointercancel', handlePointerCancel, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('touchmove', preventHeldScroll, { passive: false });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove, true);
      window.removeEventListener('pointerup', handlePointerUp, true);
      window.removeEventListener('pointercancel', handlePointerCancel, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('touchmove', preventHeldScroll);
      clearPending();
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, [clearPending, closeMenu, suppressClickFrom, suppressNextClick]);

  const bindHoldActions = useCallback(({ actions, onClick }: BindOptions) => ({
    'data-interactive-gesture': true,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!event.isPrimary || event.button !== 0 || actions.length === 0) return;
      const nestedControl = (event.target as HTMLElement).closest<HTMLElement>(
        'button, input, textarea, select, [contenteditable="true"], [data-drag-handle], [data-no-hold]',
      );
      if (nestedControl && nestedControl !== event.currentTarget && !nestedControl.hasAttribute('data-hold-source')) return;
      beginPointerSequence();
      clearPending();
      if (closeTimer.current) clearTimeout(closeTimer.current);
      setMenu(null);
      menuRef.current = null;
      pointerId.current = event.pointerId;
      sourceElement.current = event.currentTarget;
      start.current = { x: event.clientX, y: event.clientY };
      const rect = event.currentTarget.getBoundingClientRect();
      const sourceRect = { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left };
      timer.current = setTimeout(() => {
        suppressClickFrom(sourceElement.current);
        triggerLightHaptic();
        const next: HoldActionMenuState = {
          actions,
          activeActionId: null,
          anchorX: start.current.x,
          anchorY: start.current.y,
          sourceRect,
          closing: false,
        };
        menuRef.current = next;
        setMenu(next);
        timer.current = null;
      }, LONG_PRESS_DELAY_MS);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (pointerId.current !== event.pointerId || menuRef.current || !timer.current) return;
      if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > LONG_PRESS_MOVE_TOLERANCE_PX) clearPending();
    },
    onPointerCancel: (event: PointerEvent<HTMLElement>) => {
      if (pointerId.current === event.pointerId && !menuRef.current) clearPending();
    },
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      clearPending();
      suppressClickFrom(event.currentTarget);
      sourceElement.current = event.currentTarget;
      const rect = event.currentTarget.getBoundingClientRect();
      const next: HoldActionMenuState = {
        actions,
        activeActionId: null,
        anchorX: event.clientX,
        anchorY: event.clientY,
        sourceRect: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left },
        closing: false,
      };
      pointerId.current = null;
      menuRef.current = next;
      setMenu(next);
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (consumeIfSuppressed(event.currentTarget)) {
        event.preventDefault();
        return;
      }
      onClick?.();
    },
  }), [beginPointerSequence, clearPending, consumeIfSuppressed, suppressClickFrom]);

  return { menu, bindHoldActions, closeMenu, chooseAction };
}
