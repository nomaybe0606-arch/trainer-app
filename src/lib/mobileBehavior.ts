const formSelector = 'input:not([type="hidden"]), select, textarea';

const isElementVisible = (element: HTMLElement) => {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
};

const isEditableField = (element: EventTarget | null): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement => {
  if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement)) return false;
  if (element.disabled || (!(element instanceof HTMLSelectElement) && element.readOnly)) return false;
  if (element instanceof HTMLInputElement && ['button', 'checkbox', 'color', 'file', 'radio', 'range', 'reset', 'submit'].includes(element.type)) return false;
  return true;
};

const fieldValue = (element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => element.value.trim();

const fieldScope = (element: HTMLElement) =>
  element.closest('[role="dialog"], [data-form-scope], form, .fixed.inset-0') ?? document.body;

const focusNextEmptyField = (current: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => {
  const scope = fieldScope(current);
  const fields = Array.from(scope.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(formSelector))
    .filter(field => !field.disabled && (field instanceof HTMLSelectElement || !field.readOnly) && isElementVisible(field));
  const currentIndex = fields.indexOf(current);
  const afterCurrent = currentIndex >= 0 ? fields.slice(currentIndex + 1) : fields;
  const beforeCurrent = currentIndex >= 0 ? fields.slice(0, currentIndex) : [];
  const next = [...afterCurrent, ...beforeCurrent].find(field => !fieldValue(field)) ?? afterCurrent[0];

  if (next) {
    next.focus({ preventScroll: false });
    if (next instanceof HTMLInputElement || next instanceof HTMLTextAreaElement) next.select();
    return;
  }

  current.blur();
};

const handleEnterNavigation = (event: KeyboardEvent) => {
  if (event.key !== 'Enter' || event.isComposing) return;
  if (!isEditableField(event.target)) return;
  if (event.target instanceof HTMLTextAreaElement && event.shiftKey) return;

  event.preventDefault();
  focusNextEmptyField(event.target);
};

const handleFocusIn = (event: FocusEvent) => {
  if (!isEditableField(event.target)) return;
  event.target.setAttribute('enterkeyhint', 'next');
};

const isModalOverlay = (element: HTMLElement) =>
  element.classList.contains('fixed') &&
  element.classList.contains('inset-0') &&
  Array.from(element.classList).some(className => className.startsWith('bg-black'));

const closeModalFromOverlay = (overlay: HTMLElement) => {
  const closeButton = overlay.querySelector<HTMLButtonElement>(
    'button[aria-label*="Закры"], button[aria-label*="Отмена"], button.btn-ghost, button.btn-secondary'
  );
  closeButton?.click();
};

const handleOverlayClick = (event: MouseEvent) => {
  if (!(event.target instanceof HTMLElement)) return;
  if (!isModalOverlay(event.target)) return;
  closeModalFromOverlay(event.target);
};

const isInteractiveTouchTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  Boolean(target.closest('button, a, input, select, textarea, [role="button"]'));

export function installMobileBehavior() {
  document.addEventListener('keydown', handleEnterNavigation, true);
  document.addEventListener('focusin', handleFocusIn, true);
  document.addEventListener('click', handleOverlayClick);

  let lastTouchEnd = 0;
  document.addEventListener('touchend', event => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300 && !isInteractiveTouchTarget(event.target)) event.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
}
