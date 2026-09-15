import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';

const getViewportStyle = (): CSSProperties => {
  const viewport = window.visualViewport;
  if (!viewport) return {};

  return {
    height: `${viewport.height}px`,
    top: `${viewport.offsetTop}px`,
    bottom: 'auto',
  };
};

export function useVisualViewportStyle() {
  const [style, setStyle] = useState<CSSProperties>(() =>
    typeof window === 'undefined' ? {} : getViewportStyle(),
  );

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const update = () => setStyle(getViewportStyle());
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    window.addEventListener('orientationchange', update);

    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return style;
}

/** Keep the focused field in the sheet's own scroll region as iOS changes its visual viewport. */
export function useKeyboardAwareSheetScroll(open: boolean) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const revealFocusedField = useCallback(() => {
    const scroller = scrollerRef.current;
    const field = document.activeElement;
    if (!scroller || !(field instanceof HTMLElement) || !scroller.contains(field)) return;
    const bounds = scroller.getBoundingClientRect();
    const fieldBounds = field.getBoundingClientRect();
    const resultSpace = Math.min(96, bounds.height / 3);
    if (fieldBounds.bottom > bounds.bottom - resultSpace) {
      scroller.scrollTop += fieldBounds.top - bounds.top - 12;
    } else if (fieldBounds.top < bounds.top + 12) {
      scroller.scrollTop += fieldBounds.top - bounds.top - 12;
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const revealAfterLayout = () => window.requestAnimationFrame(revealFocusedField);
    viewport?.addEventListener('resize', revealAfterLayout);
    viewport?.addEventListener('scroll', revealAfterLayout);
    return () => {
      document.body.style.overflow = previousOverflow;
      viewport?.removeEventListener('resize', revealAfterLayout);
      viewport?.removeEventListener('scroll', revealAfterLayout);
    };
  }, [open, revealFocusedField]);

  const onFocusCapture = useCallback(() => {
    window.requestAnimationFrame(revealFocusedField);
  }, [revealFocusedField]);
  return { scrollerRef, onFocusCapture };
}
