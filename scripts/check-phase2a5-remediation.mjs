import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  clearClientBrowserData,
  clearTrainerClientBrowserData,
  loadTrainerClientExtra,
  saveTrainerClientExtra,
  trainerClientExtraKey,
} from '../src/lib/clientBrowserStorage.ts';

const root = resolve(import.meta.dirname, '..');
const source = async path => readFile(resolve(root, path), 'utf8');

class MemoryStorage {
  #values = new Map();

  get length() { return this.#values.size; }
  key(index) { return [...this.#values.keys()][index] ?? null; }
  getItem(key) { return this.#values.get(key) ?? null; }
  setItem(key, value) { this.#values.set(key, String(value)); }
  removeItem(key) { this.#values.delete(key); }
}

const storage = new MemoryStorage();
const trainerA = 'trainer-a';
const trainerB = 'trainer-b';
const clientOne = 'client-one';
const clientTwo = 'client-two';

storage.setItem(`coachflowClientMeasurements:${trainerA}:${clientOne}`, 'a-measurements');
storage.setItem(`coachflowClientMeasurementsCache:${trainerA}:${clientOne}`, 'a-cache');
storage.setItem(`coachflowClientMeasurements:${trainerB}:${clientOne}`, 'b-measurements');
storage.setItem('coachflowClientExtra:legacy-client', JSON.stringify({ email: 'legacy@example.test' }));
storage.setItem('coachflowTheme', 'dark');
saveTrainerClientExtra(trainerA, clientOne, { email: 'a@example.test' }, storage);
saveTrainerClientExtra(trainerB, clientOne, { email: 'b@example.test' }, storage);
saveTrainerClientExtra(trainerB, clientTwo, { phone: '+10000000000' }, storage);

assert.deepEqual(loadTrainerClientExtra(trainerA, clientOne, storage), { email: 'a@example.test' });
assert.deepEqual(loadTrainerClientExtra(trainerB, clientOne, storage), { email: 'b@example.test' });
assert.equal(loadTrainerClientExtra(trainerB, 'legacy-client', storage).email, undefined);
assert.equal(storage.getItem('coachflowClientExtra:legacy-client'), null);

clearTrainerClientBrowserData(trainerA, storage);
assert.equal(storage.getItem(`coachflowClientMeasurements:${trainerA}:${clientOne}`), null);
assert.equal(storage.getItem(`coachflowClientMeasurementsCache:${trainerA}:${clientOne}`), null);
assert.equal(storage.getItem(trainerClientExtraKey(trainerA, clientOne)), null);
assert.equal(storage.getItem(`coachflowClientMeasurements:${trainerB}:${clientOne}`), 'b-measurements');
assert.equal(storage.getItem(trainerClientExtraKey(trainerB, clientOne)), JSON.stringify({ email: 'b@example.test' }));
assert.equal(storage.getItem('coachflowTheme'), 'dark');

clearClientBrowserData(trainerB, clientOne, storage);
assert.equal(storage.getItem(`coachflowClientMeasurements:${trainerB}:${clientOne}`), null);
assert.equal(storage.getItem(trainerClientExtraKey(trainerB, clientOne)), null);
assert.notEqual(storage.getItem(trainerClientExtraKey(trainerB, clientTwo)), null);

const supabaseSource = await source('src/lib/supabase.ts');
const profileUpdate = supabaseSource.match(
  /export async function updateTrainerProfile[\s\S]*?export async function clearTrainerSession/,
)?.[0] ?? '';
const updatePayload = profileUpdate.match(/const updatePayload = \{[\s\S]*?\n  \};/)?.[0] ?? '';
assert.ok(updatePayload);
assert.doesNotMatch(updatePayload, /\bemail\s*,/);
assert.match(profileUpdate, /const email = user\.email \?\? '';/);
assert.match(profileUpdate, /normalizeTrainerProfile\(\{ \.\.\.updatedProfile, email \}\)/);
assert.match(supabaseSource, /clearTrainerClientBrowserData\(sessionData\.session\.user\.id\)/);
assert.match(supabaseSource, /if \(previousTrainerId\) clearTrainerClientBrowserData\(previousTrainerId\)/);

const profileSource = await source('src/components/TrainerProfile.tsx');
const emailInput = profileSource.match(/<input\s+type="email"[\s\S]*?\/>/)?.[0] ?? '';
assert.match(emailInput, /readOnly/);
assert.doesNotMatch(emailInput, /onChange=/);
assert.match(profileSource, /Email для входа берётся из Supabase Auth/);

const workoutSource = await source('src/lib/workoutService.ts');
const workoutDelete = workoutSource.match(
  /export async function deleteWorkoutCompletely[\s\S]*?\n\}/,
)?.[0] ?? '';
assert.equal((workoutDelete.match(/\.from\('workouts'\)/g) ?? []).length, 1);
assert.doesNotMatch(workoutDelete, /workout_exercises|workout_exercise_sets/);
assert.match(workoutDelete, /\.eq\('trainer_id', getTrainerId\(\)\)/);
assert.match(workoutDelete, /if \(error\) throw error/);
assert.match(workoutDelete, /if \(!data\) throw new Error/);

const clientProfileSource = await source('src/components/ClientProfile.tsx');
const clientDelete = clientProfileSource.match(
  /const deleteClient = async \(\) => \{[\s\S]*?\n  \};\n\n  const deleteTemplate/,
)?.[0] ?? '';
assert.equal((clientDelete.match(/\.from\('clients'\)/g) ?? []).length, 1);
assert.doesNotMatch(clientDelete, /\.from\('workouts'\)/);
assert.match(clientDelete, /clearClientBrowserData\(trainerId, clientId\)/);
assert.match(clientDelete, /if \(error\) throw error/);
assert.match(clientDelete, /if \(!data\) throw new Error/);

console.log('Phase 2A.5 focused remediation checks passed.');
