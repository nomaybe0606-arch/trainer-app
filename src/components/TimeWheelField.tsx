import { Clock, X } from 'lucide-react';
import { useState } from 'react';
import TimeWheel from './TimeWheel';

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
        className={`pressable-icon inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 transition-colors hover:bg-gray-50 ${className}`}
      >
        <Clock className="w-4 h-4 text-primary-600 shrink-0" />
        <span className="text-sm text-gray-500">{value || placeholder}</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[70] bg-black/40 flex items-end" onMouseDown={event => event.target === event.currentTarget && setOpen(false)}>
          <div className="bg-white w-full rounded-t-2xl overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">{label}</h2>
              <button onClick={() => setOpen(false)} className="btn-ghost p-1.5">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4">
              <TimeWheel value={draft} onChange={setDraft} />
              <button onClick={save} className="btn-primary w-full py-3 mt-2">
                Готово
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
