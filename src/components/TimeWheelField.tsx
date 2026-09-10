import { Clock } from 'lucide-react';
import { useState } from 'react';
import TimeWheel from './TimeWheel';
import BottomSheet from './BottomSheet';

interface TimeWheelFieldProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  className?: string;
}

export default function TimeWheelField({
  value,
  onChange,
  label = 'Время',
  placeholder = 'Выбрать время',
  className = '',
}: TimeWheelFieldProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value || '09:00');

  const openPicker = () => {
    setDraft(value || '09:00');
    setOpen(true);
  };

  const save = () => {
    onChange(draft);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={openPicker}
        aria-label={`${label}: ${value || placeholder}`}
        title={value || placeholder}
        className={`cf-meta-control pressable inline-flex shrink-0 items-center gap-2 ${className}`}
      >
        <Clock className="w-4 h-4 text-primary-600 shrink-0" />
        <span className="text-sm text-gray-500">{value || placeholder}</span>
      </button>

      {open && (
        <BottomSheet title={label} onClose={() => setOpen(false)}>
            <div className="pb-2">
              <TimeWheel value={draft} onChange={setDraft} />
              <div className="mt-2 flex justify-end">
              <button onClick={save} className="btn-primary px-5">
                Готово
              </button>
              </div>
            </div>
        </BottomSheet>
      )}
    </>
  );
}
