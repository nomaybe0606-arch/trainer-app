import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { DEFAULT_NAVIGATION, normalizeNavigation, readNavigation, saveNavigation } from '../src/lib/bottomNavigation.ts';

const values = new Map();
globalThis.localStorage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
};
globalThis.window = { dispatchEvent: () => {} };
globalThis.CustomEvent = class { constructor(type, options) { this.type = type; this.detail = options?.detail; } };

assert.deepEqual(normalizeNavigation(['clients', 'clients', 'unknown']), ['clients', 'settings']);
assert.deepEqual(normalizeNavigation(['dashboard', 'clients', 'ai', 'workout-builder', 'settings', 'unknown']), DEFAULT_NAVIGATION);
assert.deepEqual(readNavigation('trainer-a'), DEFAULT_NAVIGATION);
saveNavigation('trainer-a', ['clients', 'dashboard', 'settings']);
assert.deepEqual(readNavigation('trainer-a'), ['clients', 'dashboard', 'settings']);
assert.deepEqual(readNavigation('trainer-b'), DEFAULT_NAVIGATION);
saveNavigation('trainer-a', DEFAULT_NAVIGATION);
assert.deepEqual(readNavigation('trainer-a'), DEFAULT_NAVIGATION);
const compiled = await build({
  entryPoints: ['src/lib/navigationProfile.ts'], bundle: true, write: false, platform: 'node', format: 'esm',
  plugins: [{ name: 'auth-fixture', setup(plugin) {
    plugin.onResolve({ filter: /\/supabase$/ }, () => ({ path: 'supabase', namespace: 'fixture' }));
    plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `
      export const getTrainerId=()=>globalThis.navigationFixture.trainerId;
      export const supabase={auth:{getUser:async()=>({data:{user:{id:globalThis.navigationFixture.trainerId,user_metadata:{coachmode_bottom_navigation:globalThis.navigationFixture.remote}}},error:null}),updateUser:async({data})=>{globalThis.navigationFixture.sent=data.coachmode_bottom_navigation;return {error:globalThis.navigationFixture.fail?new Error('offline'):null};}}};
    `, loader: 'js' }));
  } }],
});
const profile = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
globalThis.navigationFixture = { trainerId: 'trainer-a', remote: ['dashboard', 'settings'], fail: false };
await profile.loadAccountNavigation('trainer-a');
assert.deepEqual(readNavigation('trainer-a'), ['dashboard', 'settings']);
await profile.persistAccountNavigation('trainer-a', ['clients', 'settings']);
assert.deepEqual(globalThis.navigationFixture.sent, ['clients', 'settings']);
globalThis.navigationFixture.fail = true;
await assert.rejects(() => profile.persistAccountNavigation('trainer-a', ['dashboard', 'settings']));
assert.deepEqual(readNavigation('trainer-a'), ['clients', 'settings']);
await assert.rejects(() => profile.persistAccountNavigation('trainer-b', ['clients', 'settings']));
console.log('Bottom navigation checks passed: normalization, mandatory settings, account isolation, remote sync, rejected write rollback, reset.');
