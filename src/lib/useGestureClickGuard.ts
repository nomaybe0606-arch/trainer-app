import { useCallback, useEffect, useRef } from 'react';

/**
 * Suppresses only the synthetic click produced by the same completed
 * long-press gesture. A new pointer sequence always starts clean, so a stale
 * guard can never consume the user's next independent tap.
 */
export function useGestureClickGuard() {
  const suppressedTarget = useRef<HTMLElement | null>(null);
  const suppressGlobalClick = useRef(false);

  useEffect(() => {
    const beginIndependentPointerSequence = () => {
      suppressGlobalClick.current = false;
      suppressedTarget.current = null;
    };
    const consumeLongPressClick = (event: MouseEvent) => {
      if (!suppressGlobalClick.current) return;
      suppressGlobalClick.current = false;
      suppressedTarget.current = null;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener('pointerdown', beginIndependentPointerSequence, true);
    window.addEventListener('click', consumeLongPressClick, true);
    return () => {
      window.removeEventListener('pointerdown', beginIndependentPointerSequence, true);
      window.removeEventListener('click', consumeLongPressClick, true);
    };
  }, []);

  const beginPointerSequence = useCallback(() => {
    suppressedTarget.current = null;
    suppressGlobalClick.current = false;
  }, []);

  const suppressClickFrom = useCallback((element: HTMLElement | null) => {
    suppressedTarget.current = element;
  }, []);

  const suppressNextClick = useCallback(() => {
    suppressGlobalClick.current = true;
  }, []);

  const consumeIfSuppressed = useCallback((element: HTMLElement) => {
    const shouldSuppress = suppressedTarget.current === element;
    suppressedTarget.current = null;
    if (shouldSuppress) suppressGlobalClick.current = false;
    return shouldSuppress;
  }, []);

  return { beginPointerSequence, suppressClickFrom, suppressNextClick, consumeIfSuppressed };
}
