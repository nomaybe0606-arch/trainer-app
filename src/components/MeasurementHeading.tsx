import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import BottomSheet from './BottomSheet';
import { measurementTypeOf, secondLabel, weightUnitLabel, weightUnitOf, type WeightUnit, type MeasurementType } from '../lib/exerciseMeasurements';

export interface MeasurementChoice { weightUnit: WeightUnit; measurementType: MeasurementType }
interface Props {
  kind: 'weight' | 'second'; weightUnit?: WeightUnit; measurementType?: MeasurementType;
  hasSecondValues: boolean; disabled?: boolean;
  onChange: (choice: MeasurementChoice, clearSecond: boolean) => Promise<void> | void;
}
/** The same compact column heading is used by the plan and the running editor. */
export default function MeasurementHeading({ kind, weightUnit, measurementType, hasSecondValues, disabled, onChange }: Props) {
  const unit = weightUnitOf(weightUnit), type = measurementTypeOf(measurementType);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<MeasurementChoice | null>(null);
  const [position, setPosition] = useState({ top: 0, left: 0, width: 200 });
  const anchor = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const lock = useRef(false), id = useId();
  const close = useCallback(() => { setOpen(false); anchor.current?.focus({ preventScroll: true }); }, []);
  const apply = async (choice: MeasurementChoice, clear: boolean) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setOpen(false); setConfirmation(null);
    try { await onChange(choice, clear); }
    catch (error) { alert((error as Error).message || 'Изменение не подтверждено. Черновик сохранён.'); }
    finally { lock.current = false; setBusy(false); }
  };
  const choose = (value: string) => {
    const choice = { weightUnit: kind === 'weight' ? weightUnitOf(value) : unit,
      measurementType: kind === 'second' ? measurementTypeOf(value) : type };
    close();
    if (choice.weightUnit === unit && choice.measurementType === type) return;
    if (choice.measurementType !== type && hasSecondValues) setConfirmation(choice);
    else void apply(choice, false);
  };
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = anchor.current?.getBoundingClientRect(); if (!rect) return;
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth, bottom = top + (viewport?.height ?? window.innerHeight);
      let edge = bottom - 8;
      const nav = document.querySelector('.cf-nav')?.getBoundingClientRect();
      if (nav && nav.top > top && nav.top < edge) edge = nav.top - 8;
      const height = menu.current?.offsetHeight || 100;
      const y = rect.bottom + 4 + height <= edge ? rect.bottom + 4 : rect.top - height - 4;
      if (y < top + 8 || rect.bottom < top || rect.top > bottom) { setOpen(false); return; }
      setPosition({ width: Math.min(200, width - 16), left: Math.max(left + 8, Math.min(rect.left, left + width - 208)), top: y });
    };
    const outside = (event: Event) => {
      if (event.target instanceof Node && !anchor.current?.contains(event.target) && !menu.current?.contains(event.target)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.key === 'Tab') { setOpen(false); return; }
      if (!menu.current?.contains(document.activeElement)) return;
      const buttons = [...menu.current.querySelectorAll<HTMLButtonElement>('button')];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'ArrowDown' ? (index + 1) % buttons.length : event.key === 'ArrowUp' ? (index + buttons.length - 1) % buttons.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : null;
      if (next !== null) { event.preventDefault(); buttons[next]?.focus({ preventScroll: true }); }
    };
    update(); menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', key);
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true);
    window.visualViewport?.addEventListener('resize', update); window.visualViewport?.addEventListener('scroll', update);
    return () => {
      document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key);
      window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true);
      window.visualViewport?.removeEventListener('resize', update); window.visualViewport?.removeEventListener('scroll', update);
    };
  }, [open, close]);
  const options = kind === 'weight' ? [['kg', 'Килограммы (кг)'], ['lb', 'Фунты (lb)']] : [['reps', 'Повторения'], ['time', 'Время (секунды)']];
  return <>
    <button ref={anchor} type="button" className="cf-measurement-heading" data-measurement-heading={kind}
      disabled={disabled || busy} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(!open)} onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); } }}>
      {kind === 'weight' ? `Вес, ${weightUnitLabel(unit)}` : secondLabel(type)}<ChevronDown className="h-3 w-3 shrink-0" />
    </button>
    {open && createPortal(<div ref={menu} id={id} role="menu" className="cf-measurement-menu" style={position}>
      {options.map(([value, label]) => <button type="button" role="menuitemradio" key={value}
        aria-checked={value === (kind === 'weight' ? unit : type)} onClick={() => choose(value)}>
        <span>{label}</span>{value === (kind === 'weight' ? unit : type) && <Check className="h-3.5 w-3.5" />}
      </button>)}
    </div>, document.body)}
    {confirmation && <BottomSheet title="Изменить тип измерения?" onClose={() => setConfirmation(null)}>
      <p className="text-sm text-gray-600">Введённые {type === 'reps' ? 'повторения' : 'значения времени'} в подходах этого упражнения будут очищены. Вес и остальные настройки сохранятся.</p>
      <div className="mt-4 flex gap-2"><button type="button" className="btn-secondary flex-1" onClick={() => setConfirmation(null)}>Отмена</button>
        <button type="button" className="btn-primary flex-1" onClick={() => void apply(confirmation, true)}>Изменить</button></div>
    </BottomSheet>}
  </>;
}
