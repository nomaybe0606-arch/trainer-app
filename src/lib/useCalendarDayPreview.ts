import { useCallback, useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { LONG_PRESS_MOVE_TOLERANCE_PX } from './interactionTimings';
import { useGestureClickGuard } from './useGestureClickGuard';

export const CALENDAR_HOLD_DELAY_MS = 450;
export const CALENDAR_HOVER_DELAY_MS = 350;
export interface CalendarDayPreviewState { date: string; anchor: HTMLElement; mode: 'hold' | 'hover' | 'keyboard'; scope: string }

/** A pending hold permits scrolling; an activated hold stays open as the finger moves. */
export function useCalendarDayPreview(scope: string) {
  const [preview, setPreview] = useState<CalendarDayPreviewState | null>(null);
  const current = useRef<CalendarDayPreviewState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const press = useRef<{ pointerId: number; x: number; y: number; anchor: HTMLElement } | null>(null);
  const pendingAnchor = useRef<HTMLElement | null>(null);
  const { beginPointerSequence, suppressClickFrom, suppressNextClick, consumeIfSuppressed } = useGestureClickGuard();
  const previewId = useId(), instructionsId = useId();
  const clearTimer = useCallback(() => { if (timer.current) clearTimeout(timer.current); timer.current = null; pendingAnchor.current = null; }, []);
  const dismiss = useCallback(() => { clearTimer(); press.current = null; current.current = null; setPreview(null); }, [clearTimer]);
  const suppressPressClick = useCallback(() => {
    suppressClickFrom(press.current?.anchor ?? current.current?.anchor ?? null); suppressNextClick();
  }, [suppressClickFrom, suppressNextClick]);

  useEffect(() => {
    dismiss();
    const cancel = () => { if(press.current)suppressPressClick(); dismiss(); };
    const visibility = () => { if (document.visibilityState !== 'visible') dismiss(); };
    const keyboard = () => beginPointerSequence();
    const move = (event: globalThis.PointerEvent) => {
      const held = press.current; if (!held || held.pointerId !== event.pointerId) return;
      if (current.current?.mode === 'hold') return;
      const rect = held.anchor.getBoundingClientRect();
      if (Math.hypot(event.clientX-held.x,event.clientY-held.y)>LONG_PRESS_MOVE_TOLERANCE_PX ||
        event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom) {
        suppressPressClick(); dismiss();
      }
    };
    const end = (event: globalThis.PointerEvent) => { if (press.current?.pointerId === event.pointerId) dismiss(); };
    const touchMove = (event: TouchEvent) => {
      if (!press.current || current.current?.mode !== 'hold') return;
      if (event.touches.length !== 1) { cancel(); return; }
      // Register before the first move so Safari cannot claim an activated
      // hold as a native pan while the finger moves away from the date.
      if (event.cancelable) event.preventDefault();
    };
    const touchStart = (event: TouchEvent) => { if (event.touches.length > 1) cancel(); };
    const touchEnd = () => { if (press.current) dismiss(); };
    const scroll = (event:Event) => {
      if(event.target instanceof Node&&document.getElementById(previewId)?.contains(event.target))return;
      cancel();
    };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('touchmove', touchMove, { passive: false });
    window.addEventListener('touchstart', touchStart, { passive: true });
    window.addEventListener('touchend', touchEnd); window.addEventListener('touchcancel', touchEnd);
    window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
    window.addEventListener('pointerdown', cancel, true);
    window.addEventListener('keydown', keyboard, true);
    window.addEventListener('scroll', scroll, true); window.addEventListener('resize', cancel);
    window.addEventListener('blur', cancel); window.addEventListener('pagehide', cancel);
    document.addEventListener('visibilitychange', visibility);
    window.visualViewport?.addEventListener('resize', cancel); window.visualViewport?.addEventListener('scroll', cancel);
    return () => {
      clearTimer(); press.current = null; current.current = null;
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end, true); window.removeEventListener('pointercancel', end, true);
      window.removeEventListener('touchmove', touchMove); window.removeEventListener('touchstart', touchStart);
      window.removeEventListener('touchend', touchEnd); window.removeEventListener('touchcancel', touchEnd);
      window.removeEventListener('pointerdown', cancel, true); window.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', cancel);
      window.removeEventListener('keydown', keyboard, true);
      window.removeEventListener('blur', cancel); window.removeEventListener('pagehide', cancel); document.removeEventListener('visibilitychange', visibility);
      window.visualViewport?.removeEventListener('resize', cancel); window.visualViewport?.removeEventListener('scroll', cancel);
    };
  }, [scope, clearTimer, dismiss, suppressPressClick, previewId, beginPointerSequence]);

  const open = (date: string, anchor: HTMLElement, mode: CalendarDayPreviewState['mode']) => {
    const next = { date, anchor, mode, scope }; current.current = next; setPreview(next);
  };
  const bindDatePreview = (date: string, onSelect: () => void) => ({
    'data-calendar-date': date,
    'data-interactive-gesture': true,
    'aria-describedby': preview?.scope===scope && preview.date===date ? `${instructionsId} ${previewId}` : instructionsId,
    'aria-keyshortcuts': 'Alt+ArrowDown',
    onPointerEnter: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType!=='mouse' || event.buttons!==0 || current.current?.mode==='keyboard') return;
      clearTimer(); const anchor=event.currentTarget; pendingAnchor.current=anchor;
      timer.current=setTimeout(()=>{timer.current=null;pendingAnchor.current=null;open(date,anchor,'hover');},CALENDAR_HOVER_DELAY_MS);
    },
    onPointerLeave: (event: PointerEvent<HTMLButtonElement>) => {
      if (press.current?.anchor === event.currentTarget && current.current?.mode === 'hold') return;
      if (pendingAnchor.current===event.currentTarget || current.current?.anchor===event.currentTarget && current.current.mode!=='keyboard') {
        if(press.current)suppressPressClick();dismiss();
      }
    },
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      dismiss(); beginPointerSequence();
      if (!event.isPrimary || event.button!==0 || event.pointerType==='mouse') return;
      const anchor=event.currentTarget; press.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY,anchor}; pendingAnchor.current=anchor;
      timer.current=setTimeout(()=>{
        timer.current=null;pendingAnchor.current=null;
        if (!press.current || !anchor.isConnected) return;
        suppressPressClick(); open(date,anchor,'hold');
      },CALENDAR_HOLD_DELAY_MS);
    },
    onContextMenu: (event: MouseEvent<HTMLButtonElement>) => event.preventDefault(),
    onDragStart: (event: React.DragEvent<HTMLButtonElement>) => event.preventDefault(),
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.altKey && event.key==='ArrowDown') {
        event.preventDefault(); clearTimer();
        if (current.current?.anchor===event.currentTarget) dismiss(); else open(date,event.currentTarget,'keyboard');
      } else if (event.key==='Escape' && current.current) { event.preventDefault(); event.stopPropagation(); dismiss(); }
      else if (event.key==='Enter' || event.key===' ') { dismiss(); beginPointerSequence(); }
      else if (current.current?.mode==='keyboard' && ['PageDown','PageUp'].includes(event.key)) {
        const list=document.getElementById(previewId)?.querySelector('[data-preview-content]');
        if (list) { event.preventDefault(); list.scrollTop+=(event.key==='PageDown'?1:-1)*list.clientHeight; }
      }
    },
    onBlur: (event:FocusEvent<HTMLButtonElement>) => {
      if(current.current?.anchor===event.currentTarget||pendingAnchor.current===event.currentTarget||press.current?.anchor===event.currentTarget)dismiss();
    },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      dismiss(); if (consumeIfSuppressed(event.currentTarget)) { event.preventDefault(); return; } onSelect();
    },
  });
  return { preview:preview?.scope===scope?preview:null, previewId, instructionsId, bindDatePreview, dismissDatePreview:dismiss };
}
