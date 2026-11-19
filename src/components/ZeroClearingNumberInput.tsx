import { useEffect, useState, type InputHTMLAttributes } from 'react';
import { handleEnterNavigation } from '../lib/mobileBehavior';
import { normalizeWorkoutNumber } from '../lib/workoutNumberInput';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> & {
  value: number | null;
  onValueChange: (value: string) => void;
};

export default function ZeroClearingNumberInput({ value, onValueChange, onFocus, onBlur, onKeyDown, ...props }: Props) {
  const [draft, setDraft] = useState(() => value == null ? '' : String(value));
  const [editing, setEditing] = useState(false);
  const inputMode = props.inputMode ?? (props.step === 'any' || Number(props.step ?? 1) % 1 ? 'decimal' : 'numeric');
  const invalidDraft = normalizeWorkoutNumber(draft, inputMode === 'numeric') === null;

  useEffect(() => {
    if (!editing && !invalidDraft) setDraft(value == null ? '' : String(value));
  }, [value, editing, invalidDraft]);

  return (
    <input
      {...props}
      type="text"
      inputMode={inputMode}
      data-number-field
      autoComplete="off"
      spellCheck={false}
      aria-invalid={invalidDraft || props['aria-invalid'] || undefined}
      value={editing || invalidDraft ? draft : (value == null ? '' : value)}
      onFocus={event => {
        if (!invalidDraft) setDraft(value === 0 ? '' : (value == null ? '' : String(value)));
        setEditing(true);
        onFocus?.(event);
      }}
      onChange={event => {
        setDraft(event.target.value);
        const normalized = normalizeWorkoutNumber(event.target.value, inputMode === 'numeric');
        // Partial/invalid numbers stay visible without overwriting saved data.
        if (normalized !== null) onValueChange(normalized);
      }}
      onKeyDown={event => { handleEnterNavigation(event.nativeEvent); onKeyDown?.(event); }}
      onBlur={event => {
        if (draft === '') setDraft('0');
        setEditing(false);
        onBlur?.(event);
      }}
    />
  );
}
