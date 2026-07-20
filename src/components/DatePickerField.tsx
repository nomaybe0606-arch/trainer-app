import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useState } from 'react';
import { usePreferences } from '../lib/preferencesContext';

interface Props {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  className?: string;
}

const toValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const fromValue = (value: string) => value ? new Date(`${value}T00:00:00`) : new Date();
const sameMonth = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
const calendarDays = (month: Date) => {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
};

export default function DatePickerField({ value, onChange, label = 'Выберите дату', placeholder = 'Дата', className = '' }: Props) {
  const { language } = usePreferences();
  const locale = language === 'en' ? 'en-US' : 'ru-RU';
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => fromValue(value));
  const today = toValue(new Date());
  const formatted = value
    ? fromValue(value).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    : placeholder;

  const openPicker = () => {
    setMonth(fromValue(value));
    setOpen(true);
  };

  return (
    <>
      <button type="button" onClick={openPicker} aria-label={`${label}: ${formatted}`} title={formatted} className={`pressable-icon inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 transition-colors hover:bg-gray-50 ${className}`}>
        <span className="text-sm text-gray-500">{formatted}</span>
        <Calendar className="h-4 w-4 shrink-0 text-primary-600" />
      </button>

      {open && (
        <div className="fixed inset-0 z-[70] flex items-end bg-black/40" onMouseDown={event => event.target === event.currentTarget && setOpen(false)}>
          <div className="w-full rounded-t-2xl bg-white">
            <div className="flex items-center justify-between border-b border-gray-100 p-4">
              <h2 className="text-base font-bold text-gray-900">{label}</h2>
              <button type="button" onClick={() => setOpen(false)} className="btn-ghost p-1.5"><X className="h-5 w-5" /></button>
            </div>
            <div className="mx-auto max-w-md p-4">
              <div className="mb-3 flex items-center justify-between">
                <button type="button" onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() - 1, 1))} className="btn-ghost p-2"><ChevronLeft className="h-4 w-4" /></button>
                <p className="text-sm font-semibold capitalize text-gray-900">{month.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</p>
                <button type="button" onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() + 1, 1))} className="btn-ghost p-2"><ChevronRight className="h-4 w-4" /></button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {(language === 'en' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']).map(day => <div key={day} className="py-1 text-[10px] font-medium text-gray-400">{day}</div>)}
                {calendarDays(month).map(day => {
                  const dayValue = toValue(day);
                  const selected = dayValue === value;
                  const isToday = dayValue === today;
                  return (
                    <button type="button" key={dayValue} onClick={() => { onChange(dayValue); setOpen(false); }} className={`pressable h-10 rounded-lg text-sm transition-colors ${selected ? 'bg-primary-600 font-semibold text-white' : sameMonth(day, month) ? 'text-gray-900 hover:bg-gray-100' : 'text-gray-300 hover:bg-gray-50'} ${isToday && !selected ? 'ring-1 ring-inset ring-primary-300' : ''}`}>
                      {day.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
