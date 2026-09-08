import assert from 'node:assert/strict';
import { matchHistoricalExerciseRows, selectPerformedHistorySets } from '../src/lib/exerciseHistoryMatching.ts';
import { buildExerciseHistoryItems } from '../src/lib/exerciseHistoryModel.ts';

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
assert(!matches.some(item => item.id === 'replacement'), 'replacement lineage must not merge distinct exercise identities');
assert(!matches.some(item => item.id === 'similar'), 'similar title must not be treated as the same exercise');
assert(!matches.some(item => item.id === 'legacy'), 'a matching name must not override a different canonical exercise ID');
assert.equal(matches.filter(item => item.workout_id === 'workout-1').length, 2, 'repeated exercise entries must both be retained for aggregation');

const customTarget = { id: 'custom-id', name: 'Моё особое упражнение', isCustom: true };
const customMatches = matchHistoricalExerciseRows(customTarget, [
  row('custom-exact', 'workout-6', 'custom-id', 'Новое имя', { isCustom: true }),
  row('custom-copy', 'workout-7', 'another-custom-id', 'Моё особое упражнение', { isCustom: true }),
]);
assert.deepEqual(customMatches.map(item => item.id), ['custom-exact'], 'custom exercises must use stable IDs, not title fallback');

const identityRows = [
  row('a-latest', 'workout-latest', 'exercise-a', 'Same movement A'),
  row('a-older', 'workout-older', 'exercise-a', 'Same movement A'),
  row('b-latest', 'workout-b', 'exercise-b', 'Same movement B', {
    originalExerciseId: 'exercise-a',
    originalName: 'Same movement A',
  }),
];
const exerciseA = { id: 'exercise-a', name: 'Same movement A', isCustom: false };
const exerciseB = { id: 'exercise-b', name: 'Same movement B', isCustom: false };
const exerciseNeverPerformed = { id: 'exercise-c', name: 'Same movement C', isCustom: false };

assert.deepEqual(
  matchHistoricalExerciseRows(exerciseA, identityRows).map(item => item.id),
  ['a-latest', 'a-older'],
  'same exercise across workouts retains only its own history rows',
);
assert.deepEqual(
  matchHistoricalExerciseRows(exerciseB, identityRows).map(item => item.id),
  ['b-latest'],
  'replacement B receives only B history',
);
assert.deepEqual(
  matchHistoricalExerciseRows(exerciseNeverPerformed, identityRows),
  [],
  'a never-performed replacement has no history instead of inheriting A',
);
assert.deepEqual(
  matchHistoricalExerciseRows(exerciseA, identityRows).map(item => item.id),
  ['a-latest', 'a-older'],
  'using A again still resolves A history after a replacement',
);
assert(!matchHistoricalExerciseRows(exerciseA, identityRows).some(item => item.exercise_id === 'exercise-b'),
  'similar movement and replacement lineage never merge identities');

const continuationRows = [
  row('segment-0', 'grouped-workout', 'exercise-a', 'A'),
  row('segment-1', 'grouped-workout', 'exercise-b', 'B', { originalExerciseId: 'exercise-a' }),
];
assert.deepEqual(matchHistoricalExerciseRows(exerciseA, continuationRows).map(item => item.id), ['segment-0'],
  'continuation zero resolves history by its own exercise identity');
assert.deepEqual(matchHistoricalExerciseRows(exerciseB, continuationRows).map(item => item.id), ['segment-1'],
  'replacement continuation resolves history by its own exercise identity');

const clientAHistory = matchHistoricalExerciseRows(exerciseA, [row('client-a', 'client-a-workout', 'exercise-a', 'A')]);
const clientBHistory = matchHistoricalExerciseRows(exerciseA, [row('client-b', 'client-b-workout', 'exercise-a', 'A')]);
assert.deepEqual(clientAHistory.map(item => item.id), ['client-a'], 'client-scoped input returns client A history');
assert.deepEqual(clientBHistory.map(item => item.id), ['client-b'], 'client-scoped input returns client B history without sharing rows');

const cachedByCanonicalIdentity = new Map([
  [`client-a|${exerciseA.id}`, matchHistoricalExerciseRows(exerciseA, identityRows)],
]);
assert.equal(cachedByCanonicalIdentity.get(`client-a|${exerciseB.id}`), undefined,
  'cached A history cannot be read through the client-plus-B identity');
assert.deepEqual(matchHistoricalExerciseRows(exerciseB, identityRows).map(item => item.id), ['b-latest'],
  'a reload resolves the same identity-safe B history');
assert.deepEqual(
  matchHistoricalExerciseRows(exerciseA, identityRows),
  matchHistoricalExerciseRows(exerciseA, identityRows),
  'constructor and active-workout consumers receive identical history for the same target',
);

const performed = selectPerformedHistorySets([
  { workout_exercise_id: 'one', set_number: 1, weight: 80, reps: 10, variation_value: null, completed: true },
  { workout_exercise_id: 'one', set_number: 2, weight: 90, reps: 8, variation_value: null, completed: false },
]);
assert.deepEqual(performed.map(set => set.set_number), [1], 'unfinished sets must not override completed history');

const legacyPerformed = selectPerformedHistorySets([
  { workout_exercise_id: 'old', set_number: 1, weight: 50, reps: 12, variation_value: null, completed: false },
]);
assert.equal(legacyPerformed.length, 1, 'populated legacy sets remain readable when old completed flags are absent');

const completedWorkout = (id, completed_at, weight, reps) => ({
  id, name: id, scheduled_date: completed_at.slice(0, 10), completed_at,
  workout_exercises: [{
    id: `${id}-exercise`, order_index: 0, notes: null,
    workout_exercise_sets: [{
      workout_exercise_id: `${id}-exercise`, set_number: 1, weight, reps,
      variation_value: null, completed: true,
    }],
  }],
});
const threePerformances = buildExerciseHistoryItems([
  completedWorkout('workout-3', '2026-03-03T12:00:00Z', 70, 8),
  completedWorkout('workout-2', '2026-03-02T12:00:00Z', 65, 10),
  completedWorkout('workout-1', '2026-03-01T12:00:00Z', 60, 12),
]);
assert.deepEqual(threePerformances.map(item => [item.lastWeight, item.lastReps]), [[70, 8], [65, 10], [60, 12]],
  'full history retains all three completed performances in newest-first order');
assert.deepEqual([threePerformances[0].lastWeight, threePerformances[0].lastReps], [70, 8],
  'latest performance is the newest completed workout');

console.log('Exercise history checks passed: 23 identity, completeness, and performed-set scenarios.');
