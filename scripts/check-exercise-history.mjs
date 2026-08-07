import assert from 'node:assert/strict';
import { matchHistoricalExerciseRows, selectPerformedHistorySets } from '../src/lib/exerciseHistoryMatching.ts';

const exerciseRelation = (name, is_custom = false) => ({ name, is_custom });
const row = (id, workout_id, exercise_id, name, options = {}) => ({
  id,
  workout_id,
  exercise_id,
  order_index: options.orderIndex ?? 0,
  original_exercise_id: options.originalExerciseId ?? null,
  notes: null,
  exercise: exerciseRelation(name, options.isCustom ?? false),
  original_exercise: options.originalName ? exerciseRelation(options.originalName, options.originalIsCustom ?? false) : null,
});

const target = { id: 'stable-id', name: 'Жим ногами в тренажёре', isCustom: false };
const rows = [
  row('recent', 'workout-1', 'stable-id', 'Новое название после переименования'),
  row('older', 'workout-2', 'stable-id', 'Жим ногами в тренажёре'),
  row('replacement', 'workout-3', 'replacement-id', 'Гакк-приседания', { originalExerciseId: 'stable-id', originalName: 'Жим ногами в тренажёре' }),
  row('similar', 'workout-4', 'similar-id', 'Жим платформы ногами'),
  row('legacy', 'workout-5', 'legacy-standard-id', 'Жим ногами в тренажере'),
  row('repeat', 'workout-1', 'stable-id', 'Жим ногами в тренажёре'),
];

const matches = matchHistoricalExerciseRows(target, rows);
assert(matches.some(item => item.id === 'recent'), 'renamed exercise must match by stable exercise_id');
assert(matches.some(item => item.id === 'older'), 'exercise from several workouts ago must remain available');
assert(matches.some(item => item.id === 'replacement'), 'replacement lineage must match original_exercise_id');
assert(!matches.some(item => item.id === 'similar'), 'similar title must not be treated as the same exercise');
assert(matches.some(item => item.id === 'legacy'), 'old standard-library ID must match by exact normalized standard name');
assert.equal(matches.filter(item => item.workout_id === 'workout-1').length, 2, 'repeated exercise entries must both be retained for aggregation');

const customTarget = { id: 'custom-id', name: 'Моё особое упражнение', isCustom: true };
const customMatches = matchHistoricalExerciseRows(customTarget, [
  row('custom-exact', 'workout-6', 'custom-id', 'Новое имя', { isCustom: true }),
  row('custom-copy', 'workout-7', 'another-custom-id', 'Моё особое упражнение', { isCustom: true }),
]);
assert.deepEqual(customMatches.map(item => item.id), ['custom-exact'], 'custom exercises must use stable IDs, not title fallback');

const performed = selectPerformedHistorySets([
  { workout_exercise_id: 'one', set_number: 1, weight: 80, reps: 10, variation_value: null, completed: true },
  { workout_exercise_id: 'one', set_number: 2, weight: 90, reps: 8, variation_value: null, completed: false },
]);
assert.deepEqual(performed.map(set => set.set_number), [1], 'unfinished sets must not override completed history');

const legacyPerformed = selectPerformedHistorySets([
  { workout_exercise_id: 'old', set_number: 1, weight: 50, reps: 12, variation_value: null, completed: false },
]);
assert.equal(legacyPerformed.length, 1, 'populated legacy sets remain readable when old completed flags are absent');

console.log('Exercise history checks passed: 9 scenarios.');
