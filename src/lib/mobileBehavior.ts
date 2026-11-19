const formSelector = 'input:not([type="hidden"]), select, textarea';

const isElementVisible = (element: HTMLElement) => {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
};

const isEditableField = (element: EventTarget | null): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement => {
  if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement)) return false;
  if (element.matches(':disabled') || (!(element instanceof HTMLSelectElement) && element.readOnly)) return false;
  if (element instanceof HTMLInputElement && ['button', 'checkbox', 'color', 'file', 'radio', 'range', 'reset', 'submit'].includes(element.type)) return false;
  return true;
};

const fieldValue = (element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => element.value.trim();

const availableInput = (field: HTMLInputElement) => isEditableField(field) && field.tabIndex >= 0 &&
  !field.closest('[inert], [hidden], [aria-hidden="true"]') && isElementVisible(field);

export const nextWorkoutInput = (current: HTMLInputElement) => {
  const scope = current.closest('[data-input-flow="sequential"]');
  if (!scope || !current.matches('[data-set-input]')) return null;
  const fields = [...scope.querySelectorAll<HTMLInputElement>('input[data-set-input]')].filter(availableInput);
  const index = fields.indexOf(current);
  return index < 0 ? null : fields[index + 1] ?? null;
};

export const advanceWorkoutInput = (current: HTMLInputElement) => {
  const next = nextWorkoutInput(current);
  if (!next) { current.blur(); return; }
  // Synchronous native focus keeps iOS's keyboard gesture context. Let the
  // browser reveal the field; never schedule page-wide scroll restoration.
  next.focus({ preventScroll: false });
  try { next.select(); } catch { /* Selection is unavailable for some native input types. */ }
};

const fieldScope = (element: HTMLElement) =>
  element.closest('[role="dialog"], [data-form-scope], form, .fixed.inset-0') ?? document.body;

const focusNextEmptyField = (current: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => {
  if (current instanceof HTMLInputElement && current.matches('[data-set-input]') && current.closest('[data-input-flow="sequential"]')) {
    advanceWorkoutInput(current);
    return;
  }
  const scope = fieldScope(current);
  const fields = Array.from(scope.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(formSelector))
    .filter(field => field instanceof HTMLInputElement && availableInput(field));
  const currentIndex = fields.indexOf(current);
  const afterCurrent = currentIndex >= 0 ? fields.slice(currentIndex + 1) : fields;
  const beforeCurrent = currentIndex >= 0 ? fields.slice(0, currentIndex) : [];
  const next = current.closest('[data-input-flow="sequential"]')
    ? afterCurrent.find(field => field.matches('[data-set-input]'))
    : [...afterCurrent, ...beforeCurrent].find(field => !fieldValue(field)) ?? afterCurrent[0];

  if (next) {
    next.focus({ preventScroll: false });
    if (next instanceof HTMLInputElement || next instanceof HTMLTextAreaElement) next.select();
    return;
  }

  current.blur();
};

export const handleEnterNavigation = (event: KeyboardEvent) => {
  if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented) return;
  if (!isEditableField(event.target)) return;
  // Textareas are intentionally multiline: Enter must always insert a line
  // break. Only single-line fields participate in form focus navigation.
  if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;

  event.preventDefault();
  if (event.repeat) return;
  focusNextEmptyField(event.target);
};

const handleFocusIn = (event: FocusEvent) => {
  if (!isEditableField(event.target)) return;
  if (event.target instanceof HTMLSelectElement) return;
  const sequential = event.target instanceof HTMLInputElement && event.target.matches('[data-set-input]') && event.target.closest('[data-input-flow="sequential"]');
  event.target.setAttribute('enterkeyhint', event.target instanceof HTMLTextAreaElement ? 'enter' : sequential && !nextWorkoutInput(event.target as HTMLInputElement) ? 'done' : 'next');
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

export function installMobileBehavior() {
  document.addEventListener('keydown', handleEnterNavigation, true);
  document.addEventListener('focusin', handleFocusIn, true);
  document.addEventListener('click', handleOverlayClick);
}
