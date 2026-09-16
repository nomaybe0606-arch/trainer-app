import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addParallelWorkoutParticipant,
  clearParallelWorkoutGroups,
  findParallelWorkoutGroup,
  groupedWorkoutIds,
  loadParallelWorkoutGroups,
  parallelWorkoutGroupsStorageKey,
  removeParallelWorkoutParticipant,
  saveParallelWorkoutGroups,
} from '../src/lib/parallelWorkoutGroup.ts';

const memoryStorage = () => {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
};

const participant = (suffix, clientSuffix = suffix) => ({
  workoutId: `workout-${suffix}`,
  clientId: `client-${clientSuffix}`,
  clientName: `Клиент ${clientSuffix}`,
  workoutName: `Тренировка ${suffix}`,
  scheduledDate: '2026-09-17',
  scheduledTime: '10:00',
});

const storage = memoryStorage();
let groups = addParallelWorkoutParticipant([], participant('a'), participant('b'), () => 'group-1');
assert.equal(groups.length, 1);
assert.deepEqual(groups[0].participants.map(item => item.workoutId), ['workout-a', 'workout-b']);

groups = addParallelWorkoutParticipant(groups, participant('a'), participant('c'), () => 'unused');
assert.deepEqual(groups[0].participants.map(item => item.workoutId), ['workout-a', 'workout-b', 'workout-c']);
assert.equal(findParallelWorkoutGroup(groups, 'workout-b')?.id, 'group-1');
assert.equal(groupedWorkoutIds(groups).size, 3);

const duplicateClient = addParallelWorkoutParticipant(groups, participant('a'), participant('d', 'b'));
assert.deepEqual(duplicateClient, groups, 'one client cannot occupy two tabs in the same group');

saveParallelWorkoutGroups('trainer-a', groups, storage);
assert.deepEqual(loadParallelWorkoutGroups('trainer-a', storage), groups, 'session group survives a reload');
assert.deepEqual(loadParallelWorkoutGroups('trainer-b', storage), [], 'trainer namespaces stay isolated');

groups = removeParallelWorkoutParticipant(groups, 'workout-b');
assert.deepEqual(groups[0].participants.map(item => item.workoutId), ['workout-a', 'workout-c']);
groups = removeParallelWorkoutParticipant(groups, 'workout-c');
assert.deepEqual(groups, [], 'a one-workout group dissolves back to normal workout mode');

saveParallelWorkoutGroups('trainer-a', groups, storage);
assert.equal(storage.getItem(parallelWorkoutGroupsStorageKey('trainer-a')), null);
saveParallelWorkoutGroups('trainer-a', addParallelWorkoutParticipant([], participant('a'), participant('b'), () => 'group-2'), storage);
clearParallelWorkoutGroups('trainer-a', storage);
assert.equal(storage.getItem(parallelWorkoutGroupsStorageKey('trainer-a')), null, 'logout cleanup removes private group state');

const progression = readFileSync('src/components/ProgressionView.tsx', 'utf8');
assert.match(progression, /await drainWorkoutSaveQueues\(\);[\s\S]*?onNavigate\('progression'/, 'switching drains the current workout queues first');
assert.match(progression, /bindGroupActions\([\s\S]*?label: 'Закрыть вкладку'/, 'participant tabs reuse the shared long-press action contract');
assert.match(progression, /const finished = await saveAll\(true\);[\s\S]*?removeParallelWorkoutParticipant\(parallelGroups, workoutId\)/, 'finish removes only the completed tab');
assert.match(progression, /status !== 'completed' && activeParallelGroup/, 'completed workouts are not rendered as active group tabs');

const app = readFileSync('src/App.tsx', 'utf8');
assert.match(app, /if \(activeTrainerId\) clearParallelWorkoutGroups\(activeTrainerId\)/, 'logout or account switch clears private group session state');

console.log('Parallel workout group checks passed: independent IDs, switching model, close/dissolve, reload, and trainer isolation.');
