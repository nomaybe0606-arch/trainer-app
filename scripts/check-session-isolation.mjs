import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  authStorageModeFromPreference,
  createStableAuthStorageController,
  resolveAuthStorageMode,
  TrainerIdentityState,
  writeIdentityScopedStorage,
} from '../src/lib/sessionIsolation.ts';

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

const deferred = () => {
  let resolvePromise;
  const promise = new Promise(resolve => { resolvePromise = resolve; });
  return { promise, resolve: resolvePromise };
};

const trainerA = 'trainer-a';
const trainerB = 'trainer-b';
const clientId = 'client-one';
const measurementKey = trainerId =>
  `coachflowClientMeasurementsCache:${trainerId}:${clientId}`;

async function delayedMeasurementWrite(identityState, storage, request, value) {
  const identity = identityState.capture();
  assert.ok(identity);
  await request.promise;
  return writeIdentityScopedStorage(
    identityState,
    identity,
    storage,
    measurementKey(identity.trainerId),
    value,
  );
}

// A. A delayed Trainer A response cannot restore cache after logout cleanup.
{
  const storage = new MemoryStorage();
  const identityState = new TrainerIdentityState();
  identityState.transition(trainerA);
  const request = deferred();
  const pendingWrite = delayedMeasurementWrite(identityState, storage, request, 'trainer-a-data');

  identityState.transition('', true);
  storage.removeItem(measurementKey(trainerA));
  request.resolve();

  assert.equal(await pendingWrite, false);
  assert.equal(storage.getItem(measurementKey(trainerA)), null);
}

// B. A response started by A cannot write into either A or B after account switch.
{
  const storage = new MemoryStorage();
  const identityState = new TrainerIdentityState();
  identityState.transition(trainerA);
  const request = deferred();
  const pendingWrite = delayedMeasurementWrite(identityState, storage, request, 'trainer-a-data');

  identityState.transition('', true);
  storage.removeItem(measurementKey(trainerA));
  identityState.transition(trainerB);
  request.resolve();

  assert.equal(await pendingWrite, false);
  assert.equal(storage.getItem(measurementKey(trainerA)), null);
  assert.equal(storage.getItem(measurementKey(trainerB)), null);
  assert.equal(storage.getItem(measurementKey('')), null);
}

// C. Successful account deletion invalidates in-flight writes before cleanup.
{
  const storage = new MemoryStorage();
  const identityState = new TrainerIdentityState();
  identityState.transition(trainerA);
  const request = deferred();
  const pendingWrite = delayedMeasurementWrite(identityState, storage, request, 'trainer-a-data');

  identityState.transition('', true);
  storage.removeItem(measurementKey(trainerA));
  request.resolve();

  assert.equal(await pendingWrite, false);
  assert.equal(storage.length, 0);
}

// D. Storage mode is tab-local runtime state, not a mutable preference lookup.
{
  const authKey = 'coachflowAuthSession';
  const sharedLocalStorage = new MemoryStorage();
  const persistentTabStorage = new MemoryStorage();
  const privateTabStorage = new MemoryStorage();
  sharedLocalStorage.setItem('coachflowRememberTrainerSession', 'true');

  const persistentTab = createStableAuthStorageController(
    sharedLocalStorage,
    persistentTabStorage,
    authStorageModeFromPreference(sharedLocalStorage.getItem('coachflowRememberTrainerSession')),
  );
  const persistentSession = { access_token: 'token-a', user: { id: trainerA } };
  persistentTab.storage.setItem(authKey, JSON.stringify(persistentSession));

  sharedLocalStorage.setItem('coachflowRememberTrainerSession', 'false');
  assert.equal(persistentTab.getMode(), 'persistent');
  assert.deepEqual(JSON.parse(persistentTab.storage.getItem(authKey)), persistentSession);
  assert.equal(persistentTabStorage.getItem(authKey), null);
  assert.equal(
    resolveAuthStorageMode('persistent', sharedLocalStorage.getItem('coachflowRememberTrainerSession')),
    'persistent',
  );

  const privateTab = createStableAuthStorageController(
    sharedLocalStorage,
    privateTabStorage,
    'session',
  );
  const privateSession = { access_token: 'token-b', user: { id: trainerB } };
  privateTab.storage.setItem(authKey, JSON.stringify(privateSession));
  assert.equal(sharedLocalStorage.getItem(authKey), JSON.stringify(persistentSession));
  assert.equal(privateTab.matchesAuthEvent(authKey, persistentSession), false);
  assert.equal(privateTab.matchesAuthEvent(authKey, null), false);

  const refreshedPrivateSession = { access_token: 'token-b-refreshed', user: { id: trainerB } };
  privateTab.storage.setItem(authKey, JSON.stringify(refreshedPrivateSession));
  assert.equal(privateTab.matchesAuthEvent(authKey, refreshedPrivateSession), true);

  const refreshedPrivateTab = createStableAuthStorageController(
    sharedLocalStorage,
    privateTabStorage,
    'session',
  );
  assert.deepEqual(JSON.parse(refreshedPrivateTab.storage.getItem(authKey)), refreshedPrivateSession);

  privateTab.storage.removeItem(authKey);
  assert.equal(privateTab.matchesAuthEvent(authKey, null), true);
  assert.equal(privateTabStorage.getItem(authKey), null);
  assert.equal(sharedLocalStorage.getItem(authKey), JSON.stringify(persistentSession));
  assert.equal(persistentTab.matchesAuthEvent(authKey, null), false);

  const persistentSessionB = { access_token: 'persistent-token-b', user: { id: trainerB } };
  sharedLocalStorage.setItem(authKey, JSON.stringify(persistentSessionB));
  assert.equal(persistentTab.matchesAuthEvent(authKey, persistentSessionB), true);

  persistentTab.suspendWrites();
  persistentTab.storage.setItem(authKey, JSON.stringify(persistentSession));
  assert.equal(sharedLocalStorage.getItem(authKey), JSON.stringify(persistentSessionB));
  persistentTab.resumeWrites();
  persistentTab.storage.setItem(authKey, JSON.stringify(persistentSession));
  assert.equal(sharedLocalStorage.getItem(authKey), JSON.stringify(persistentSession));
}

const progressSource = await source('src/lib/clientProgressService.ts');
assert.doesNotMatch(progressSource, /getTrainerId\(\)/);
assert.match(progressSource, /loadClientMeasurementsForIdentity\(captureTrainerIdentity\(\), clientId\)/);
assert.match(progressSource, /const identity = captureTrainerIdentity\(\);/);
assert.match(progressSource, /assertTrainerIdentityCurrent\(identity\);/);
assert.match(progressSource, /writeTrainerIdentityScopedStorage\(/);
assert.match(progressSource, /removeTrainerIdentityScopedStorage\(/);
assert.doesNotMatch(progressSource, /localStorage\.setItem\(/);

const supabaseSource = await source('src/lib/supabase.ts');
assert.match(supabaseSource, /createStableAuthStorageController\(/);
assert.match(supabaseSource, /matchesAuthEvent\(AUTH_STORAGE_KEY, session\)/);
assert.doesNotMatch(supabaseSource, /rememberTrainerSession\(\) \? localStorage : sessionStorage/);
assert.match(supabaseSource, /trainerIdentityState\.transition\('', true\);[\s\S]*clearTrainerClientBrowserData\(sessionData\.session\.user\.id\)/);
assert.match(supabaseSource, /clearSelectedAuthSession\(\);\s+authStateCallbacks\.forEach\(callback => callback\(false, ''\)\);/);

console.log('Session isolation regressions A-D passed.');
