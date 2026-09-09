import { useState } from 'react';

interface Point { date: string; value: number; detail?: string }

/** Only visualizes supplied facts; never infers identity or loads more history. */
export default function PerformanceTrend({ points, label, unit }: { points: Point[]; label: string; unit: string }) {
  const [selected, setSelected] = useState<number | null>(null);
  if (points.length < 2) return null;
  const index = Math.min(selected ?? points.length - 1, points.length - 1);
  const point = points[index];
  const minimum = Math.min(...points.map(item => item.value));
  const maximum = Math.max(...points.map(item => item.value));
  const x = (i: number) => 12 + (i / (points.length - 1)) * 276;
  const y = (value: number) => 76 - ((value - minimum) / (maximum - minimum || 1)) * 60;
  return <figure className="py-3">
    <figcaption className="flex flex-wrap justify-between gap-1 text-xs text-gray-500">
      <span>{label}</span><span>{point.date} · <strong className="text-gray-800">{point.value} {unit}</strong>{point.detail ? ` · ${point.detail}` : ''}</span>
    </figcaption>
    <svg viewBox="0 0 300 92" className="mt-2 h-24 w-full touch-pan-y text-primary-500" role="slider" tabIndex={0}
      aria-label={label} aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={index + 1}
      aria-valuetext={`${point.date}: ${point.value} ${unit}${point.detail ? `, ${point.detail}` : ''}`}
      onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        setSelected(event.key === 'Home' ? 0 : event.key === 'End' ? points.length - 1 : Math.max(0, Math.min(points.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1))));
      }}
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId);
        const rect = event.currentTarget.getBoundingClientRect();
        setSelected(Math.max(0, Math.min(points.length - 1, Math.round((((event.clientX - rect.left) / rect.width) * 300 - 12) / 276 * (points.length - 1)))));
      }}
      onPointerMove={event => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const rect = event.currentTarget.getBoundingClientRect();
        setSelected(Math.max(0, Math.min(points.length - 1, Math.round((((event.clientX - rect.left) / rect.width) * 300 - 12) / 276 * (points.length - 1)))));
      }}>
      <path d={points.map((item, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(item.value)}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d={`M${x(index)},4 V88`} stroke="currentColor" strokeOpacity=".2" strokeDasharray="3 3" />
      <circle cx={x(index)} cy={y(point.value)} r="4" fill="currentColor" />
    </svg>
    <p className="text-[11px] text-gray-500">{points[0].date} — {points[points.length - 1].date} · {points.length} записей. Коснитесь графика или используйте стрелки.</p>
  </figure>;
}
