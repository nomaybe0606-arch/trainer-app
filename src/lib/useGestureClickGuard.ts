import { useCallback, useRef } from 'react';

/**
 * Suppresses only the synthetic click produced by the same completed
 * long-press gesture. A new pointer sequence always starts clean, so a stale
 * guard can never consume the user's next independent tap.
 */
export function useGestureClickGuard() {
  const suppressedTarget = useRef<HTMLElement | null>(null);

  const beginPointerSequence = useCallback(() => {
    suppressedTarget.current = null;
  }, []);

  const suppressClickFrom = useCallback((element: HTMLElement | null) => {
    suppressedTarget.current = element;
  }, []);

  const consumeIfSuppressed = useCallback((element: HTMLElement) => {
    const shouldSuppress = suppressedTarget.current === element;
    suppressedTarget.current = null;
    return shouldSuppress;
  }, []);

  return { beginPointerSequence, suppressClickFrom, consumeIfSuppressed };
}
