import { formatPerformance, type ExerciseMeasurement } from './exerciseMeasurements.ts';

interface Row {
  id: string;
  weight: number | null;
  reps: number;
  duration_seconds?: number | null;
  completed: boolean;
}
type Entry = ExerciseMeasurement & { sets: Row[] };

export function validResult(ex: ExerciseMeasurement, row: Row) {
  return ex.measurementType === 'time'
    ? Number.isFinite(row.duration_seconds) && Number(row.duration_seconds) > 0
    : Number.isInteger(row.reps) && row.reps > 0;
}

export function setSummary(ex: Entry) {
  const values = ex.sets.map(row => formatPerformance(row.weight, row.reps, row.duration_seconds, ex.weightUnit, ex.measurementType));
  if (!values.length) return 'Нет подходов';
  if (values.every(value => value === values[0])) return values.length + ' × ' + values[0];
  return values.join(' / ');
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
