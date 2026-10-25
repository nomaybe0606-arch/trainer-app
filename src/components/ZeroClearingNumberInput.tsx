import { useEffect, useState, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> & {
  value: number | null;
  onValueChange: (value: string) => void;
};

export default function ZeroClearingNumberInput({ value, onValueChange, onFocus, onBlur, ...props }: Props) {
  const [draft, setDraft] = useState(() => value == null ? '' : String(value));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(value == null ? '' : String(value));
  }, [value, editing]);

  return (
    <input
      {...props}
      type="number"
      inputMode={props.inputMode ?? (Number(props.step ?? 1) % 1 ? 'decimal' : 'numeric')}
      value={editing ? draft : (value == null ? '' : value)}
      onFocus={event => {
        setDraft(value === 0 ? '' : (value == null ? '' : String(value)));
        setEditing(true);
        onFocus?.(event);
      }}
      onChange={event => {
        setDraft(event.target.value);
        // A partial decimal/exponent is not an intentional clear-to-zero.
        if (!event.currentTarget.validity.badInput) onValueChange(event.target.value);
      }}
      onBlur={event => {
        if (draft === '') setDraft('0');
        setEditing(false);
        onBlur?.(event);
      }}
    />
  );
}
