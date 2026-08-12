import assert from 'node:assert/strict';
import {
  appendWorkoutSetState,
  KeyedAsyncQueue,
  removeWorkoutSetState,
  updateWorkoutExerciseState,
  updateWorkoutSetState,
} from '../src/lib/workoutState.ts';

const makeSet = (id, weight = 0, reps = 0) => ({
  id,
  set_number: Number(id.replace(/\D/g, '')) || 1,
  weight,
  reps,
  rpe: null,
  variation_value: null,
  completed: false,
});

const makeExercise = (id, sets) => ({
  id,
  exerciseId: `${id}-library`,
  exerciseName: id,
  muscleGroup: 'test',
  equipment: 'test',
  variationType: 'none',
  notes: '',
  historyState: 'empty',
  sets,
});

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const updateSet = (state, exerciseId, setId, values) =>
  updateWorkoutSetState(state, exerciseId, setId, set => ({ ...set, ...values }));

// A late add response must append to the current state, not to the state from pointer/click time.
let state = [makeExercise('exercise-a', [makeSet('set-1')])];
const addResponse = deferred();
const pendingAdd = addResponse.promise.then(newSet => {
  state = appendWorkoutSetState(state, 'exercise-a', newSet);
});
state = updateSet(state, 'exercise-a', 'set-1', { weight: 80 });
addResponse.resolve(makeSet('set-2'));
await pendingAdd;
assert.equal(state[0].sets[0].weight, 80, 'weight entered while add was pending must survive');
assert.deepEqual(state[0].sets.map(set => set.id), ['set-1', 'set-2']);

// A late delete response removes only its target from the latest collection.
state = [makeExercise('exercise-a', [makeSet('set-1'), makeSet('set-2')])];
const deleteResponse = deferred();
const pendingDelete = deleteResponse.promise.then(() => {
  state = removeWorkoutSetState(state, 'exercise-a', 'set-2');
});
state = updateSet(state, 'exercise-a', 'set-1', { reps: 12 });
deleteResponse.resolve();
await pendingDelete;
assert.equal(state[0].sets.length, 1, 'only the requested set must be removed');
assert.equal(state[0].sets[0].reps, 12, 'reps entered while delete was pending must survive');

// Two rapid local edits always reduce from the latest value.
state = [makeExercise('exercise-a', [makeSet('set-1')])];
state = updateSet(state, 'exercise-a', 'set-1', { weight: 100 });
state = updateSet(state, 'exercise-a', 'set-1', { weight: 105 });
assert.equal(state[0].sets[0].weight, 105, 'the second rapid edit must remain visible');

// Unrelated async responses may finish in reverse order without restoring either snapshot.
state = [
  makeExercise('exercise-a', [makeSet('set-1', 40, 10)]),
  makeExercise('exercise-b', [makeSet('set-3', 20, 15)]),
];
const slowResponse = deferred();
const fastResponse = deferred();
const slowCommit = slowResponse.promise.then(() => {
  state = appendWorkoutSetState(state, 'exercise-a', makeSet('set-2'));
});
const fastCommit = fastResponse.promise.then(() => {
  state = updateSet(state, 'exercise-b', 'set-3', { reps: 18 });
});
fastResponse.resolve();
await fastCommit;
slowResponse.resolve();
await slowCommit;
assert.equal(state[1].sets[0].reps, 18, 'a later slow response must not undo a faster response');
assert.equal(state[0].sets.length, 2, 'both reverse-order responses must be represented');

// Exercise replacement changes metadata only and preserves values edited while it was pending.
state = [makeExercise('exercise-a', [makeSet('set-1', 50, 10)])];
const replaceResponse = deferred();
const pendingReplace = replaceResponse.promise.then(() => {
  state = updateWorkoutExerciseState(state, 'exercise-a', exercise => ({
    ...exercise,
    exerciseId: 'replacement-library-id',
    exerciseName: 'replacement',
  }));
});
state = updateSet(state, 'exercise-a', 'set-1', { weight: 55, reps: 11 });
replaceResponse.resolve();
await pendingReplace;
assert.equal(state[0].exerciseName, 'replacement');
assert.equal(state[0].sets[0].weight, 55, 'replacement must preserve the latest weight');
assert.equal(state[0].sets[0].reps, 11, 'replacement must preserve the latest reps');

// Same-field persistence is serialized, so an older request cannot finish last and win.
const saveQueue = new KeyedAsyncQueue();
const firstWrite = deferred();
const writes = [];
const save100 = saveQueue.enqueue('set-1:weight', async () => {
  writes.push(100);
  await firstWrite.promise;
});
const save105 = saveQueue.enqueue('set-1:weight', async () => {
  writes.push(105);
});
await Promise.resolve();
await Promise.resolve();
assert.deepEqual(writes, [100], 'the second write must wait for the first one');
firstWrite.resolve();
await Promise.all([save100, save105, saveQueue.drain()]);
assert.deepEqual(writes, [100, 105], 'same-field writes must reach storage in input order');
assert.equal(saveQueue.size, 0, 'drain must leave no pending save');

console.log('Workout stale-state regression checks passed.');
