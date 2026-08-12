const PRESSABLE_SELECTOR = [
  'button:not(.pressable-none)',
  '.pressable:not(.pressable-none)',
  '.pressable-icon:not(.pressable-none)',
].join(', ');

const MOVE_TOLERANCE_PX = 8;

interface ActivePress {
  element: HTMLElement;
  pointerId: number;
  startX: number;
  startY: number;
}

let clearInstalledPress = () => {};

export function cancelPressFeedback() {
  clearInstalledPress();
}

const isDisabled = (element: HTMLElement) =>
  element.matches(':disabled, [aria-disabled="true"]');

/**
 * Drives the shared pressed state with pointer events instead of CSS :active.
 * Mobile browsers may keep :active painted after a gesture becomes scrolling;
 * this controller has explicit cancellation paths for every gesture outcome.
 */
export function installPressFeedback() {
  let activePress: ActivePress | null = null;

  const clear = (pointerId?: number) => {
    if (!activePress || (pointerId !== undefined && activePress.pointerId !== pointerId)) return;
    activePress.element.removeAttribute('data-pressed');
    activePress = null;
  };
  clearInstalledPress = clear;

  const handlePointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    const element = event.target.closest<HTMLElement>(PRESSABLE_SELECTOR);
    if (!element || isDisabled(element)) return;

    clear();
    activePress = {
      element,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
    };
    element.setAttribute('data-pressed', 'true');
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!activePress || activePress.pointerId !== event.pointerId) return;
    const moved = Math.hypot(
      event.clientX - activePress.startX,
      event.clientY - activePress.startY,
    );
    const rect = activePress.element.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom;
    if (moved > MOVE_TOLERANCE_PX || outside) clear(event.pointerId);
  };

  const handlePointerEnd = (event: PointerEvent) => clear(event.pointerId);
  const handleScroll = () => clear();
  const handleVisibilityChange = () => {
    if (document.visibilityState !== 'visible') clear();
  };

  document.addEventListener('pointerdown', handlePointerDown, true);
  document.addEventListener('pointermove', handlePointerMove, true);
  document.addEventListener('pointerup', handlePointerEnd, true);
  document.addEventListener('pointercancel', handlePointerEnd, true);
  document.addEventListener('lostpointercapture', handlePointerEnd, true);
  document.addEventListener('scroll', handleScroll, true);
  document.addEventListener('contextmenu', handleScroll, true);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('blur', handleScroll);
}
