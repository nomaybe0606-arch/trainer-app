export type SwipeAxis = 'pending' | 'horizontal' | 'vertical';
export type SwipeRelease = 'closed' | 'open' | 'delete';

export const SWIPE_START_PX = 8;
export const SWIPE_OPEN_PX = 52;
const AXIS_DOMINANCE = 1.18;

export function lockSwipeAxis(current: SwipeAxis, deltaX: number, deltaY: number): SwipeAxis {
  if (current !== 'pending') return current;
  const horizontal = Math.abs(deltaX);
  const vertical = Math.abs(deltaY);
  if (Math.max(horizontal, vertical) < SWIPE_START_PX) return current;
  if (horizontal > vertical * AXIS_DOMINANCE) return 'horizontal';
  if (vertical > horizontal * AXIS_DOMINANCE) return 'vertical';
  return current;
}

export function fullSwipeThreshold(width: number) {
  return Math.max(168, Math.min(width * 0.58, 260));
}

export function resolveSwipeRelease(offset: number, width: number): SwipeRelease {
  const distance = Math.abs(Math.min(0, offset));
  if (distance >= fullSwipeThreshold(width)) return 'delete';
  if (distance >= SWIPE_OPEN_PX) return 'open';
  return 'closed';
}
