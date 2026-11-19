import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

const getViewportStyle = (): CSSProperties => {
  const viewport = window.visualViewport;
  if (!viewport || !Number.isFinite(viewport.height) || viewport.height <= 0 ||
      !Number.isFinite(viewport.offsetTop) || viewport.offsetTop < 0) return {};

  return {
    height: `${viewport.height}px`,
    top: `${viewport.offsetTop}px`,
    bottom: 'auto',
  };
};

export function useVisualViewportStyle(active = true) {
  const [style, setStyle] = useState<CSSProperties>(() =>
    typeof window === 'undefined' ? {} : getViewportStyle(),
  );
  const lastStyle = useRef(style);

  useLayoutEffect(() => {
    if (!active) return;
    const viewport = window.visualViewport;
    if (!viewport) return;

    let frame: number | null = null;
    const update = () => {
      const next = getViewportStyle();
      // iOS can briefly report zero geometry while resuming/rotating. Keep the
      // last usable bounds instead of collapsing the sheet and losing focus.
      if (!next.height) return;
      if (lastStyle.current.height === next.height && lastStyle.current.top === next.top) return;
      lastStyle.current = next;
      setStyle(next);
    };
    const schedule = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => { frame = null; update(); });
    };
    const onResume = () => { if (document.visibilityState === 'visible') schedule(); };
    update();
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);
    window.addEventListener('orientationchange', schedule);
    window.addEventListener('pageshow', schedule);
    document.addEventListener('visibilitychange', onResume);

    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      window.removeEventListener('orientationchange', schedule);
      window.removeEventListener('pageshow', schedule);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [active]);

  return style;
}

/** Keep the focused field in the sheet's own scroll region as iOS changes its visual viewport. */
export function useKeyboardAwareSheetScroll(open: boolean) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const revealFocusedField = useCallback(() => {
    const scroller = scrollerRef.current;
    const field = document.activeElement;
    if (!open || !scroller || !(field instanceof HTMLElement) || !scroller.contains(field) ||
        !field.matches('input:not([type="hidden"]), textarea, select, [contenteditable="true"]')) return;
    const bounds = scroller.getBoundingClientRect();
    const fieldBounds = field.getBoundingClientRect();
    if (bounds.height <= 0 || fieldBounds.height <= 0) return;
    const gap = Math.min(12, bounds.height / 4);
    // Move only the sheet, only by the clipped distance. Never align every
    // focused field to the top or move the document during keyboard animation.
    const delta = fieldBounds.height > bounds.height - 2 * gap || fieldBounds.top < bounds.top + gap
      ? fieldBounds.top - bounds.top - gap
      : Math.max(0, fieldBounds.bottom - bounds.bottom + gap);
    if (Math.abs(delta) >= 1) scroller.scrollTop += delta;
  }, [open]);
  const revealAfterLayout = useCallback(() => {
    if (!open || frameRef.current !== null) return;
    frameRef.current = window.requestAnimationFrame(() => { frameRef.current = null; revealFocusedField(); });
  }, [open, revealFocusedField]);

  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    viewport?.addEventListener('resize', revealAfterLayout);
    viewport?.addEventListener('scroll', revealAfterLayout);
    return () => {
      document.body.style.overflow = previousOverflow;
      if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      viewport?.removeEventListener('resize', revealAfterLayout);
      viewport?.removeEventListener('scroll', revealAfterLayout);
    };
  }, [open, revealAfterLayout]);

  return { scrollerRef, onFocusCapture: revealAfterLayout };
}
