const PRESSABLE_SELECTOR = [
  'button:not(.pressable-none)',
  '.pressable:not(.pressable-none)',
  '.pressable-icon:not(.pressable-none)',
].join(', ');

const MOVE_TOLERANCE_PX = 8;

interface ActivePress {
  element: HTMLElement;
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
}

let clearInstalledPress = () => {};

export function cancelPressFeedback() {
  clearInstalledPress();
}

const isDisabled = (element: HTMLElement) =>
  element.matches(':disabled, [aria-disabled="true"]');

const isEditable = (element: Element | null) =>
  element instanceof HTMLInputElement ||
  element instanceof HTMLTextAreaElement ||
  element instanceof HTMLSelectElement ||
  (element instanceof HTMLElement && element.isContentEditable);

const clearPressedAttributes = () => {
  document.querySelectorAll<HTMLElement>('[data-pressed="true"]').forEach(element => {
    element.removeAttribute('data-pressed');
  });
};

/**
 * Drives the shared pressed state with pointer events instead of CSS :active.
 * Mobile browsers may keep :active painted after a gesture becomes scrolling;
 * this controller has explicit cancellation paths for every gesture outcome.
 */
export function installPressFeedback() {
  let activePress: ActivePress | null = null;

  const clear = (pointerId?: number, cancelled = false) => {
    if (!activePress || (pointerId !== undefined && activePress.pointerId !== pointerId)) return;
    const pressedElement = activePress.element;
    const wasTouch = activePress.pointerType === 'touch';
    activePress = null;
    clearPressedAttributes();

    if (cancelled && wasTouch) {
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && !isEditable(focused) &&
        (focused === pressedElement || pressedElement.contains(focused))) {
        focused.blur();
      }
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) selection.removeAllRanges();
    }
  };
  clearInstalledPress = () => {
    clear(undefined, true);
    clearPressedAttributes();
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    const element = event.target.closest<HTMLElement>(PRESSABLE_SELECTOR);
    if (!element || isDisabled(element)) return;

    clearPressedAttributes();
    activePress = {
      element,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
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
    if (moved > MOVE_TOLERANCE_PX || outside) clear(event.pointerId, true);
  };

  const handlePointerEnd = (event: PointerEvent) => {
    if (!activePress || activePress.pointerId !== event.pointerId) {
      clearPressedAttributes();
      return;
    }
    const rect = activePress.element.getBoundingClientRect();
    const cancelled = event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom;
    clear(event.pointerId, cancelled);
  };
  const handlePointerCancel = (event: PointerEvent) => clear(event.pointerId, true);
  const handleScroll = () => {
    clear(undefined, true);
    clearPressedAttributes();
  };
  const handleVisibilityChange = () => {
    if (document.visibilityState !== 'visible') {
      clear();
      clearPressedAttributes();
    }
  };

  document.addEventListener('pointerdown', handlePointerDown, true);
  document.addEventListener('pointermove', handlePointerMove, true);
  document.addEventListener('pointerup', handlePointerEnd, true);
  document.addEventListener('pointercancel', handlePointerCancel, true);
  document.addEventListener('lostpointercapture', handlePointerCancel, true);
  document.addEventListener('scroll', handleScroll, true);
  document.addEventListener('contextmenu', handleScroll, true);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('blur', handleScroll);
}
