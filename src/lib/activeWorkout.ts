import { displayWeight, weightUnitLabel, formatPerformance, type ExerciseMeasurement } from './exerciseMeasurements.ts';

interface Row {
  id: string;
  weight: number | null;
  reps: number;
  duration_seconds?: number | null;
  completed: boolean;
  variation_value?: string | null;
}
type Entry = ExerciseMeasurement & { sets: Row[] };

export function validResult(ex: ExerciseMeasurement, row: Row) {
  return ex.measurementType === 'time'
    ? Number.isFinite(row.duration_seconds) && Number(row.duration_seconds) > 0
    : Number.isInteger(row.reps) && row.reps > 0;
}

export function setSummary(ex: Entry) {
  const rows = ex.sets;
  if (!rows.length) return 'Нет подходов';
  const timed = ex.measurementType === 'time';
  const describe = (group: Row[]) => {
    const n = group.length;
    const weights = group.map(s => displayWeight(s.weight, ex.weightUnit));
    const amounts = group.map(s => timed ? s.duration_seconds ?? null : s.reps);
    const variants = new Set(group.map(s => s.variation_value ?? null)).size > 1;
    const range = (list: (number | null)[], unit: string) => {
      const known = list.filter((v): v is number => v != null);
      if (!known.length) return '— ' + unit;
      const lo = Math.min(...known), hi = Math.max(...known);
      return (lo === hi ? lo : lo + '–' + hi) + ' ' + unit + (known.length < n ? ' / —' : '');
    };
    const load = weights.every(w => w === 0) ? '' : range(weights, weightUnitLabel(ex.weightUnit));
    const target = range(amounts.map(v => v && v > 0 ? v : null), timed ? 'сек' : 'повт.');
    if (!variants && new Set(weights).size === 1 && new Set(amounts).size === 1) {
      return [n + ' × ' + target, load].filter(Boolean).join(' · ');
    }
    if (!variants && n <= 3 && !weights.includes(null) && amounts.every(v => v && v > 0)) {
      const details = group.map(s => formatPerformance(s.weight,s.reps,s.duration_seconds,ex.weightUnit,ex.measurementType)).join(' / ');
      if (details.length <= 56) return details;
    }
    const count = n + (n >= 2 && n <= 4 ? ' подхода' : ' подходов');
    return [load, count, target, variants && 'разные варианты'].filter(Boolean).join(' · ');
  };
  const done = rows.filter(s => s.completed);
  if (!done.length || done.length === rows.length) return describe(rows);
  return 'Факт: ' + describe(done) + ' · Осталось: ' + describe(rows.filter(s => !s.completed));
}

export function workoutProgress(entries: Entry[]) {
  const seen = new Set<string>();
  let done = 0, kg = 0;
  for (const ex of entries) for (const row of ex.sets) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (!row.completed || !validResult(ex, row)) continue;
    done++;
    if (ex.measurementType !== 'time') kg += (row.weight ?? 0) * row.reps;
  }
  return { done, total: seen.size, remaining: seen.size - done, kg: Number(kg.toFixed(2)) };
}

export function completionRate(workouts: { status: string }[]) {
  const counted = workouts.filter(row => row.status !== 'draft');
  return counted.length ? Math.round(100 * counted.filter(row => row.status === 'completed').length / counted.length) : 0;
}
