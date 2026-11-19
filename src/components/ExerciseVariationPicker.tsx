import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Footprints, MoveHorizontal } from 'lucide-react';
import type { ExerciseVariationValue } from '../lib/types';

interface Props {
  type: 'grip_width' | 'stance_width';
  value: ExerciseVariationValue | null;
  onChange: (value: ExerciseVariationValue | null) => void;
  disabled?: boolean;
}
const options = [null, 'narrow', 'medium', 'wide'] as const;

export default function ExerciseVariationPicker({ type, value, onChange, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [present, setPresent] = useState(false);
  const [focusIndex, setFocusIndex] = useState(0);
  const [position, setPosition] = useState<React.CSSProperties>({ visibility: 'hidden' });
  const anchor = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const grip = type === 'grip_width';
  const label = (option: ExerciseVariationValue | null) => option === null ? (value ? 'Сбросить' : 'Не выбрано')
    : option === 'narrow' ? (grip ? 'Узкий' : 'Узкая')
      : option === 'medium' ? (grip ? 'Средний' : 'Средняя') : (grip ? 'Широкий' : 'Широкая');
  const close = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) anchor.current?.focus({ preventScroll: true });
  };
  const show = () => {
    if (disabled) return;
    setFocusIndex(Math.max(0, options.indexOf(value)));
    setPresent(true);
    setOpen(true);
  };

  useEffect(() => {
    if (open || !present) return;
    const timer = window.setTimeout(() => setPresent(false), 140);
    return () => window.clearTimeout(timer);
  }, [open, present]);

  useLayoutEffect(() => {
    if (disabled) { setOpen(false); return; }
    if (!open) return;
    let frame = 0;
    const update = () => {
      const rect = anchor.current?.getBoundingClientRect();
      if (!rect) return;
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth, height = viewport?.height ?? window.innerHeight;
      if (rect.bottom <= top || rect.top >= top + height || rect.right <= left || rect.left >= left + width) { setOpen(false); return; }
      const menuWidth = Math.min(160, width - 16);
      const menuLeft = Math.max(left + 8, Math.min(rect.right - menuWidth, left + width - menuWidth - 8));
      let topEdge = top + 8, bottomEdge = top + height - 8;
      // A visible viewport includes the floating navigation and sticky header.
      // Keep the popover clear of both, including after a keyboard/scroll change.
      for (const element of document.querySelectorAll<HTMLElement>('.cf-nav, .cf-app .sticky.top-0')) {
        const style = getComputedStyle(element);
        if (style.visibility === 'hidden' || style.display === 'none') continue;
        const boundary = element.getBoundingClientRect();
        if (boundary.right <= menuLeft || boundary.left >= menuLeft + menuWidth || boundary.bottom <= top || boundary.top >= top + height) continue;
        if (element.matches('.cf-nav')) bottomEdge = Math.min(bottomEdge, boundary.top - 8);
        else topEdge = Math.max(topEdge, boundary.bottom + 8);
      }
      if (rect.bottom > bottomEdge || rect.top < topEdge) { setOpen(false); return; }
      const below = bottomEdge - rect.bottom - 6, above = rect.top - topEdge - 6;
      const menuStyle = menu.current && getComputedStyle(menu.current);
      const naturalHeight = (menu.current?.scrollHeight ?? 184)
        + parseFloat(menuStyle?.borderTopWidth ?? '1') + parseFloat(menuStyle?.borderBottomWidth ?? '1');
      const upward = below < naturalHeight && above > below;
      const room = upward ? above : below;
      if (room < 54) { setOpen(false); return; }
      const menuHeight = Math.min(naturalHeight, room);
      setPosition({ width: menuWidth, left: menuLeft,
        top: upward ? rect.top - menuHeight - 6 : rect.bottom + 6, maxHeight: menuHeight,
        transformOrigin: upward ? 'bottom right' : 'top right' });
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    const contains = (target: EventTarget | null) => target instanceof Node && (anchor.current?.contains(target) || menu.current?.contains(target));
    const outside = (event: PointerEvent) => { if (!contains(event.target)) setOpen(false); };
    const focus = (event: FocusEvent) => { if (!contains(event.target)) setOpen(false); };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
      if (event.key === 'Tab') { setOpen(false); return; }
      if (!contains(event.target)) return;
      const buttons = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % buttons.length
          : event.key === 'ArrowUp' ? (current - 1 + buttons.length) % buttons.length : null;
      if (next !== null) { event.preventDefault(); setFocusIndex(next); buttons[next]?.focus({ preventScroll: true }); buttons[next]?.scrollIntoView({ block: 'nearest' }); }
    };
    update();
    menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', focus);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    viewportListeners('addEventListener');
    function viewportListeners(method: 'addEventListener' | 'removeEventListener') {
      window.visualViewport?.[method]('resize', schedule);
      window.visualViewport?.[method]('scroll', schedule);
    }
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      viewportListeners('removeEventListener');
    };
  // Opening owns the focus lifecycle; selection changes close the menu.
  }, [open, disabled]);

  return <>
    <button ref={anchor} type="button" disabled={disabled} data-no-swipe data-variation-trigger
      aria-label={`${grip ? 'Выбрать ширину хвата' : 'Выбрать постановку ног'}${value ? `: ${label(value).toLowerCase()}` : ''}`}
      aria-expanded={open} aria-controls={open ? id : undefined} aria-haspopup="menu" title={grip ? 'Хват' : 'Постановка ног'}
      onClick={() => open ? close() : show()}
      onKeyDown={event => { if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); show(); } }}
      className={`cf-variation-trigger pressable-icon inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg border bg-white px-2 transition-colors disabled:opacity-50 ${value ? 'border-primary-300 text-primary-600' : 'border-gray-200 text-gray-400'}`}>
      {grip ? <MoveHorizontal className="h-4 w-4" aria-hidden="true" /> : <Footprints className="h-4 w-4" aria-hidden="true" />}
      {value && <span className="text-[10px] font-medium">{value === 'narrow' ? 'узк.' : value === 'medium' ? 'ср.' : 'шир.'}</span>}
    </button>
    {present && createPortal(<div ref={menu} id={id} role="menu" aria-hidden={!open}
      aria-label={grip ? 'Ширина хвата' : 'Постановка ног'} data-variation-menu={open ? '' : undefined}
      data-state={open ? 'open' : 'closed'} className="cf-variation-menu" style={position}>
      {options.map((option, index) => <button key={option ?? 'none'} type="button" role="menuitemradio"
        aria-checked={value === option} tabIndex={open && focusIndex === index ? 0 : -1}
        onFocus={() => setFocusIndex(index)}
        onClick={() => { if (!open) return; onChange(option); close(true); }}
        className={`pressable flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-xs ${value === option ? 'bg-primary-50 font-medium text-primary-700 dark:text-primary-200' : 'text-gray-700 hover:bg-gray-50'}`}>
        {label(option)}{value === option && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>)}
    </div>, document.body)}
  </>;
}
