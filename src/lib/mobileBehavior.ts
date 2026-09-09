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

const handleEnterNavigation = (event: KeyboardEvent) => {
  if (event.key !== 'Enter' || event.isComposing) return;
  if (!isEditableField(event.target)) return;
  // Textareas are intentionally multiline: Enter must always insert a line
  // break. Only single-line fields participate in form focus navigation.
  if (event.target instanceof HTMLTextAreaElement) return;

  event.preventDefault();
  focusNextEmptyField(event.target);
};

const handleFocusIn = (event: FocusEvent) => {
  if (!isEditableField(event.target)) return;
  event.target.setAttribute('enterkeyhint', event.target instanceof HTMLTextAreaElement ? 'enter' : 'next');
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
