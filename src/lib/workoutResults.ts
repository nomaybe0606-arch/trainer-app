import { validResult } from './activeWorkout.ts';
import { displayWeight, formatPerformance, weightUnitLabel, weightUnitOf, measurementTypeOf } from './exerciseMeasurements.ts';
import { previousAtPosition } from './exerciseHistoryComparison.ts';
import type { ClientExerciseHistoryItem } from './exerciseHistoryModel.ts';
import type { WorkoutDetail, WorkoutDetailExercise, WorkoutDetailSet } from './workoutDetail.ts';

function measurement(ex: WorkoutDetailExercise) {
  return { weightUnit: weightUnitOf(ex.weight_unit), measurementType: measurementTypeOf(ex.measurement_type) };
}

function performed(ex: WorkoutDetailExercise, set: WorkoutDetailSet) {
  return set.completed === true && validResult(measurement(ex), { ...set, weight: numericWeight(set.weight) });
}

function numericWeight(value: WorkoutDetailSet['weight']) {
  return value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
}

export function resultRows(workout: WorkoutDetail) {
  // A continuation can reuse a set identity. Keep its saved exercise and count it once.
  const seen = new Set<string>();
  return workout.workout_exercises.map(ex => {
    const sets = ex.workout_exercise_sets.filter(row => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
    const facts = sets.filter(row => performed(ex, row));
    return { ex, sets, facts, name: ex.exercise?.name || 'Упражнение без названия' };
  });
}

export function resultTotals(rows: ReturnType<typeof resultRows>) {
  let done = 0, skipped = 0, unknown = 0, kg = 0;
  for (const {ex, sets, facts} of rows) {
    done += facts.length;
    skipped += sets.filter(s => s.completed === false).length;
    unknown += sets.filter(s => s.completed == null || (s.completed && !performed(ex,s))).length;
    if (ex.measurement_type === 'time' || (ex.weight_unit && ex.weight_unit !== 'kg')
      || ['Гравитрон','Резинка','TRX','Канаты'].includes(ex.exercise?.equipment ?? '')) continue;
    for (const set of facts) {
      const weight = numericWeight(set.weight);
      if (weight && weight > 0) kg += weight * set.reps;
    }
  }
  return { exercises: rows.filter(row => row.facts.length).length, done, skipped, unknown, kg: Number(kg.toFixed(2)) };
}

function performance(ex: WorkoutDetailExercise, weight: number | null, reps: number, seconds?: number | null) {
  const value = formatPerformance(weight,reps,seconds,ex.weight_unit,ex.measurement_type);
  if (weight == null) return value + ' · вес не указан';
  if (!weight && ex.exercise?.equipment === 'Без оборудования') return value + ' · свой вес';
  return value;
}

export function setResult(ex: WorkoutDetailExercise, set: WorkoutDetailSet) {
  if (set.completed === false) return 'Пропущен';
  if (!performed(ex,set)) return 'Неполные данные';
  const width = { narrow:'узкий', medium:'средний', wide:'широкий' }[set.variation_value ?? ''];
  const variant = width && (ex.exercise?.variation_type === 'stance_width'
    ? 'постановка ' + ({narrow:'узкая', medium:'средняя', wide:'широкая'}[set.variation_value ?? '']) : 'хват ' + width);
  return [performance(ex,numericWeight(set.weight),set.reps,set.duration_seconds),variant,
    set.rpe != null && 'RPE ' + set.rpe].filter(Boolean).join(' · ');
}

function delta(value: number, unit: string) {
  return (value > 0 ? '+' : '−') + Number(Math.abs(value).toFixed(2)) + ' ' + unit;
}

export function resultChanges(rows: ReturnType<typeof resultRows>, history: Record<string,ClientExerciseHistoryItem | undefined>) {
  // A split or repeated exercise can have several first sets. Never guess which one corresponds.
  const occurrences = new Map<string, number>();
  for (const {ex} of rows) occurrences.set(ex.exercise_id, (occurrences.get(ex.exercise_id) ?? 0) + 1);
  return rows.flatMap(({ex, facts, name}) => {
    if (!ex.exercise_id || !facts.length || occurrences.get(ex.exercise_id) !== 1) return [];
    const past = history[ex.exercise_id];
    const mode = measurement(ex);
    const comparable = [past, ...(past?.comparisonHistory ?? [])].find(item => item && item.date &&
      item.measurementType === mode.measurementType && item.weightUnit === mode.weightUnit);
    if (!comparable || (ex.workout_id && comparable.workoutId === ex.workout_id)) return [];
    const details = facts.flatMap(row => {
      const prior = previousAtPosition({...mode,set_number:row.set_number},comparable);
      if (!prior || (row.variation_value ?? null) !== (prior.variation ?? null)
        || (ex.exercise?.variation_type && ex.exercise.variation_type !== 'none' && !row.variation_value)
        || !validResult(mode,{id:row.id,weight:prior.weight,completed:true,reps:prior.reps,duration_seconds:prior.durationSeconds})) return [];
      // Only a known zero load can stand for an unweighted set. Legacy nulls are ambiguous.
      const weight = numericWeight(row.weight);
      if (weight == null || prior.weight == null || !Number.isFinite(prior.weight)
        || prior.weight < 0 || weight < 0 || (weight === 0) !== (prior.weight === 0)) return [];
      if (facts.some(other => other !== row && other.set_number === row.set_number)) return [];
      const diff = Number((Number(displayWeight(weight,mode.weightUnit))-Number(displayWeight(prior.weight,mode.weightUnit))).toFixed(2));
      const seconds = mode.measurementType === 'time';
      const difference = seconds ? Number(row.duration_seconds)-Number(prior.durationSeconds) : row.reps-prior.reps;
      const changes = [diff && delta(diff,weightUnitLabel(mode.weightUnit)),difference && delta(difference,seconds?'сек':'повт.')].filter(Boolean);
      return [{number:row.set_number, before:performance(ex,prior.weight,prior.reps,prior.durationSeconds),
        after:performance(ex,weight,row.reps,row.duration_seconds), change:changes.join(' · ') || 'Без изменений', changed:changes.length > 0}];
    });
    return details.length ? [{id:ex.id,name,date:comparable.date,details}] : [];
  });
}
