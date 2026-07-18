import { useEffect, useMemo, useRef } from 'react';

interface TimeWheelProps {
  value: string;
  onChange: (value: string) => void;
}

const hours = Array.from({ length: 24 }, (_, i) => i);
const minutes = Array.from({ length: 12 }, (_, i) => i * 5);
const itemHeight = 44;

function WheelColumn({ values, selected, onSelect }: {
  values: number[];
  selected: number;
  onSelect: (value: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollTimer = useRef<number | null>(null);
  const didInitialScroll = useRef(false);

  useEffect(() => {
    if (didInitialScroll.current) return;
    const index = Math.max(0, values.indexOf(selected));
    ref.current?.scrollTo({ top: index * itemHeight });
    didInitialScroll.current = true;
  }, [selected, values]);

  const handleScroll = () => {
    const node = ref.current;
    if (!node) return;

    const index = Math.min(values.length - 1, Math.max(0, Math.round(node.scrollTop / itemHeight)));
    const next = values[index]!;
    if (next !== selected) onSelect(next);

    if (scrollTimer.current) window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => {
      node.scrollTo({ top: index * itemHeight, behavior: 'smooth' });
    }, 90);
  };

  return (
    <div
      ref={ref}
      onScroll={handleScroll}
      className="relative h-44 w-20 overflow-y-auto snap-y snap-mandatory scrollbar-hide overscroll-contain"
      style={{ scrollSnapType: 'y mandatory' }}
    >
      <div className="h-[66px]" />
      {values.map((value, index) => (
        <button
          key={value}
          type="button"
          onClick={() => {
            ref.current?.scrollTo({ top: index * itemHeight, behavior: 'smooth' });
            onSelect(value);
          }}
          className="pressable-none h-11 w-full snap-center cursor-pointer text-center"
        >
          <span className={`text-2xl font-light transition-colors ${selected === value ? 'text-gray-900 font-medium' : 'text-gray-300'}`}>
            {value.toString().padStart(2, '0')}
          </span>
        </button>
      ))}
      <div className="h-[66px]" />
    </div>
  );
}

export default function TimeWheel({ value, onChange }: TimeWheelProps) {
  const [selectedHour, selectedMinute] = useMemo(() => {
    const [hour = '09', minute = '00'] = value.split(':');
    const parsedMinute = Number(minute);
    const roundedMinute = minutes.reduce((closest, current) =>
      Math.abs(current - parsedMinute) < Math.abs(closest - parsedMinute) ? current : closest
    , 0);
    return [Number(hour) || 0, roundedMinute];
  }, [value]);

  const updateTime = (hour: number, minute: number) => {
    onChange(`${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`);
  };

  return (
    <div className="relative flex items-center justify-center gap-2 py-4">
      <div className="absolute top-1/2 h-11 w-48 -translate-y-1/2 rounded-lg bg-gray-100 pointer-events-none" />
      <WheelColumn values={hours} selected={selectedHour} onSelect={hour => updateTime(hour, selectedMinute)} />
      <span className="relative text-2xl text-gray-400">:</span>
      <WheelColumn values={minutes} selected={selectedMinute} onSelect={minute => updateTime(selectedHour, minute)} />
    </div>
  );
}
