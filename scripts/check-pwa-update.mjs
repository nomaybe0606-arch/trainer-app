import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { acquireUpdateLock, releaseUpdateLock, getUpdateSafety, getUpdateSafetyRevision, subscribeUpdateSafety, hasRetainedWorkoutRecovery, inspectRetainedWorkoutRecovery, downloadRetainedWorkoutRecovery } from '../src/lib/updateSafety.ts';
import { SaveSafetyRegistry, PwaTrackedSaveQueue } from '../src/lib/pwaSaveSafety.ts';
import { canRestartWebApp, fetchWebRelease, parseWebRelease } from '../src/lib/webAppUpdate.ts';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
};
const tick = () => new Promise(resolve => setImmediate(resolve));
const registry = new SaveSafetyRegistry();
let session = 'A-epoch-1';
const captureGuard = () => { const captured = session; return () => session === captured; };
const sets = new PwaTrackedSaveQueue('A:workout:sets', registry, captureGuard);
const notes = new PwaTrackedSaveQueue('A:workout:notes', registry, captureGuard);
const structure = new PwaTrackedSaveQueue('A:workout:structure', registry);
let route = { screen: 'dashboard', hasDraft: false };
const allowed = () => canRestartWebApp(route.screen, route.hasDraft, 0, false, registry.getSnapshot());
assert.equal(allowed(), true);

// Execute the actual BottomNav callback; it removes progression from tabMemory.
const app = await read('src/App.tsx');
const helpersEnd=app.includes('function AuthenticatedApp')?app.indexOf('function AuthenticatedApp'):app.indexOf('export default function App');
const helpers = app.slice(app.indexOf('type TabScreen'), helpersEnd);
const callback = app.slice(app.indexOf('const handleBottomNavigate'), app.indexOf('const updateWorkoutDraft'));
const state = {
  screen: 'progression', navData: { clientId: 'test-client', returnTo: 'client' },
  tabMemory: { clients: { screen: 'progression', data: { clientId: 'test-client' } },
    dashboard: { screen: 'dashboard', data: {} }, settings: { screen: 'settings', data: {} },
    'workout-builder': { screen: 'workout-builder', data: {} } },
  workoutDrafts: {}, useCallback: fn => fn,getUpdateSafety,
};
state.setScreen = next => { state.screen = next; };
state.setNavData = next => { state.navData = next; };
state.setTabMemory = fn => { state.tabMemory = fn(state.tabMemory); };
state.setWorkoutDrafts = fn => { state.workoutDrafts = fn(state.workoutDrafts); };
const delayed = deferred();
const save = sets.enqueue('set-1:weight', () => delayed.promise);
assert.equal(sets.size, 1, 'Existing queue starts synchronously');
assert.equal(allowed(), false, 'Protection exists before first async boundary');
await tick();
runInNewContext(ts.transpileModule(`${helpers}\n${callback}\nhandleBottomNavigate('clients');`, {
  compilerOptions: { target: ts.ScriptTarget.ES2020 },
}).outputText, state);
route = { screen: state.screen, hasDraft: Object.values(state.workoutDrafts).some(draft => draft.dirty || draft.entries.length)
  || Object.values(state.tabMemory).some(tab => tab.screen === 'progression') };
assert.equal(route.screen, 'clients');
assert.equal(route.hasDraft, false);
assert.equal(allowed(), false, 'BottomNav cannot hide a live save');
let notifications = 0;
const unsubscribe = registry.subscribe(() => { notifications++; });
unsubscribe(); // Screen unmount/removed subscriber does not clear protection.
delayed.resolve(); await save;
assert.equal(notifications, 0);
assert.equal(allowed(), true, 'Success releases protection after unmount');

// Queued and running operations both block; same-key serialization unchanged.
const first = deferred(), second = deferred();
const order = [];
const one = sets.enqueue('set-1:weight', async () => { order.push(1); await first.promise; });
const two = sets.enqueue('set-1:weight', async () => { order.push(2); await second.promise; });
await tick(); assert.deepEqual(order, [1]);
assert.equal(registry.getSnapshot().pending, 2);
first.resolve(); await one; await tick();
assert.equal(allowed(), false); assert.deepEqual(order, [1, 2]);
second.resolve(); await two; await sets.drain(); assert.equal(allowed(), true);

// Error survives drain, navigation, new subscribers, unrelated success.
let attempts = 0;
await assert.rejects(notes.enqueue('exercise-1', async () => {
  attempts++; if (attempts === 1) throw Error('offline');
}));
await notes.drain(); // Legacy drain cannot represent an already-settled error.
route.screen = 'settings';
assert.equal(registry.getSnapshot().failed, 1); assert.equal(allowed(), false);
await sets.enqueue('set-2:reps', async () => {});
assert.equal(allowed(), false);
await registry.retryUnsaved();
assert.equal(attempts, 2); assert.equal(allowed(), true);
await registry.retryUnsaved(); assert.equal(attempts, 2, 'No duplicate writes after success');

// Failed retries do not release the lock. Cross-session retries perform no write.
let failedAttempts = 0;
await assert.rejects(sets.enqueue('set-3:weight', async () => { failedAttempts++; throw Error('offline'); }));
await registry.retryUnsaved(); assert.equal(failedAttempts, 2); assert.equal(allowed(), false);
session = 'B-epoch-2';
await registry.retryUnsaved(); assert.equal(failedAttempts, 2); assert.equal(allowed(), false);
session = 'A-epoch-3';
await registry.retryUnsaved(); assert.equal(failedAttempts, 2, 'Same ID after relogin is not the original session');
assert.equal(registry.acknowledgeUnsaved(), true); assert.equal(allowed(), true);

// Dirty note without blur survives unmount; explicit safe retry saves its value.
session = 'A-epoch-3';
let note = '';
notes.markDirty('exercise-2', async () => { note = 'unsaved note'; });
assert.equal(allowed(), false); assert.equal(registry.getSnapshot().dirty, 1);
await registry.retryUnsaved(); assert.equal(note, 'unsaved note'); assert.equal(allowed(), true);
const noteSave = deferred();
const oldNote = notes.enqueue('exercise-2', () => noteSave.promise);
notes.markDirty('exercise-2', async () => { note = 'newer note'; });
noteSave.resolve(); await oldNote;
assert.equal(allowed(), false, 'Old success cannot clear a newer unsaved value');
await registry.retryUnsaved(); assert.equal(note, 'newer note'); assert.equal(allowed(), true);

// Full successful save clears only the captured value errors/drafts, not new edits.
notes.markDirty('exercise-3', async () => {});
const resolveValues = notes.captureSavedValues();
notes.markDirty('exercise-4', async () => {});
resolveValues(); assert.equal(registry.getSnapshot().dirty, 1);
await registry.retryUnsaved(); assert.equal(allowed(), true);

notes.markDirty('exercise-5', async () => {});
const remountedNotes = new PwaTrackedSaveQueue('A:workout:notes', registry, captureGuard);
remountedNotes.captureSavedValues()();
assert.equal(allowed(), false, 'New screen/server snapshot must not acknowledge an old unsaved draft');
await registry.retryUnsaved(); assert.equal(allowed(), true);

// Do not replay ambiguous structural mutations; another success (even after
// creating a new screen queue) cannot hide the earlier failed action.
let structuralCalls = 0;
await assert.rejects(structure.enqueue('workout-structure', async () => { structuralCalls++; throw Error('offline'); }));
await registry.retryUnsaved(); assert.equal(structuralCalls, 1); assert.equal(allowed(), false);
await new PwaTrackedSaveQueue('A:workout:structure', registry).enqueue('workout-structure', async () => {});
assert.equal(allowed(), false);
const running = deferred();
const pendingStructure = structure.enqueue('workout-structure', () => running.promise);
assert.equal(registry.acknowledgeUnsaved(), false, 'Confirmation cannot release in-flight work');
running.resolve(); await pendingStructure;
assert.equal(allowed(), false); registry.acknowledgeUnsaved(); assert.equal(allowed(), true);

// Run the actual Update click handler with a stale render followed by a new save.
const notice = await read('src/components/AppUpdateNotice.tsx');
const apply = notice.slice(notice.indexOf('const recovery ='), notice.indexOf('const unsavedWorkout'));
let reloads = 0, blocked = 0, online = true;
const storageValues = new Map();
const storage = { get length(){return storageValues.size},key:i=>[...storageValues.keys()][i]??null,getItem:k=>storageValues.get(k)??null };
const guardedReload = callback => { assert.equal(getUpdateSafety().locked,true);callback();releaseUpdateLock(); };
const guard = { acquireUpdateLock, releaseUpdateLock, getUpdateSafety, getUpdateSafetyRevision, subscribeUpdateSafety, hasRetainedWorkoutRecovery, inspectRetainedWorkoutRecovery, downloadRetainedWorkoutRecovery };
const clickUpdate = () => runInNewContext(ts.transpileModule(apply + '\napply();',{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText, {
  ...guard, busy:false, getTrialBusy:()=>false, queryClient:{isMutating:()=>0}, canRestartWebApp, restartWebApp:()=>guardedReload(()=>{reloads++;}), screen: 'clients', hasDraft: false, mutations: 0, formIsOpen: () => false,
  pwaSaveSafety: registry, navigator: { onLine: online }, setBlocked: () => { blocked++; },
  window: { localStorage:storage,location: { reload: () => guardedReload(()=>{reloads++;}) } },
});
const last = deferred(), lastSave = sets.enqueue('set-4:reps', () => last.promise);
clickUpdate(); assert.equal(reloads, 0); assert.equal(blocked, 1);
last.resolve(); await lastSave; clickUpdate(); assert.equal(reloads, 1);
online = false; clickUpdate(); assert.equal(reloads, 1, 'Offline update must not reload'); online = true;
for (const screen of ['progression', 'workout-builder', 'client', 'trainer-profile']) {
  assert.equal(canRestartWebApp(screen, false, 0, false, registry.getSnapshot()), false);
}
for (const [draft, mutations, form] of [[true, 0, false], [false, 1, false], [false, 0, true]]) {
  assert.equal(canRestartWebApp('dashboard', draft, mutations, form, registry.getSnapshot()), false);
}

// Render the real component with a minimal hook/JSX harness. Exercise the actual
// Later and compact Update handlers, polling, and lifecycle callbacks.
const hookState = [], effects = [], listeners = new Map();
let hookIndex = 0, mounted = false, poll, clock = 100_000, noticeReloads = 0, queryMutations = 0;
let nextRelease = { app: 'coachflow', buildId: 'notice-release-one' };
const jsx = (type, props) => ({ type, props });
const hooks = {
  useState(initial) {
    const index = hookIndex++;
    if (!(index in hookState)) hookState[index] = initial;
    return [hookState[index], value => { hookState[index] = value; }];
  },
  useEffect(effect) { if (!mounted) effects.push(effect); },
  useSyncExternalStore: () => registry.getSnapshot(),
};
const modules = {
  react: hooks, 'react/jsx-runtime': { jsx, jsxs: jsx },
  '@tanstack/react-query': { useIsMutating: () => 0, useQueryClient:()=>({isMutating:()=>queryMutations}) },
  '@capacitor/core': { Capacitor: { isNativePlatform: () => false } },
  '../lib/webAppUpdate': { canRestartWebApp, fetchWebRelease, formIsOpen:()=>false, restartWebApp:()=>guardedReload(()=>{noticeReloads++;}) },
  '../lib/diagnostics': { recordSafeError:()=>{} },
  '../lib/pwaSaveSafety': { pwaSaveSafety: registry },
  '../lib/updateSafety': guard,
  '../lib/trialActivity': { useTrialBusy:()=>false, getTrialBusy:()=>false },
};
const exports = {};
runInNewContext(ts.transpileModule(notice.replace('import.meta.env.PROD', 'true'), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText, {
  exports, require: name => modules[name], __COACHFLOW_BUILD_ID__: 'installed-release',
  Date: { now: () => clock }, performance: { now: () => clock }, AbortController,
  fetch: async () => Response.json(nextRelease), navigator: { onLine: true },
  document: { visibilityState: 'visible', querySelectorAll: () => [],
    addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener() {} },
  window: { localStorage:storage,setTimeout, clearTimeout, setInterval: fn => { poll = fn; return 1; }, clearInterval() {},
    addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener() {},
    location: { reload: () => guardedReload(()=>{noticeReloads++;}) } },
});
const renderNotice = (screen = 'clients', hasDraft = false) => {
  hookIndex = 0;
  const tree = exports.default({ screen, hasDraft });
  mounted = true;
  return tree;
};
const buttons = tree => {
  if (!tree || typeof tree !== 'object') return [];
  return [ ...(tree.type === 'button' ? [tree] : []),
    ...[tree.props?.children].flat(Infinity).flatMap(buttons) ];
};
const button = (tree, label) => buttons(tree).find(node => node.props.children === label);
assert.equal(renderNotice(), null);
const cleanups = effects.map(effect => effect());
await tick();
button(renderNotice(), 'Позже').props.onClick();
let compact = renderNotice();
assert.equal(compact.props['data-compact'], 'true');
button(compact, 'Обновление доступно · Обновить').props.onClick();
assert.equal(noticeReloads, 1, 'Later keeps a working update action');
const compactPending = deferred();
const compactSave = sets.enqueue('compact:weight', () => compactPending.promise);
compact = renderNotice();
assert.equal(button(compact, 'Обновление доступно · Обновить').props.disabled, true);
button(compact, 'Обновление доступно · Обновить').props.onClick();
assert.equal(noticeReloads, 1, 'Compact handler rechecks pending/in-flight saves');
compactPending.resolve(); await compactSave;
button(renderNotice(), 'Обновление доступно · Обновить').props.onClick();
assert.equal(noticeReloads, 2, 'Successful save unlocks the same compact action');
assert.equal(renderNotice('progression'), null, 'Active workout has its own save recovery without an overlaid update panel');
assert.equal(button(renderNotice('clients', true), 'Обновление доступно · Обновить').props.disabled, true);
let compactAttempts = 0;
await assert.rejects(notes.enqueue('compact:note', async () => { if (++compactAttempts === 1) throw Error('offline'); }));
assert.equal(renderNotice().props['data-compact'], 'true', 'Outside the workout unsaved reminder stays in document flow');
assert.equal(button(renderNotice(), 'Обновить'), undefined, 'Unsaved state offers no reload/discard action');
assert.equal(renderNotice('progression'), null, 'Global failure cannot overlay a different active workout');
assert.equal(noticeReloads, 2);
await registry.retryUnsaved();
assert.equal(renderNotice().props['data-compact'], 'true');
clock += 300_000; poll(); await tick();
assert.equal(renderNotice().props['data-compact'], 'true', 'Same-build polling does not nag');
listeners.get('focus')({ type: 'focus' }); await tick();
assert.equal(renderNotice().props['data-compact'], 'true', 'Resume preserves deferral for this build');
nextRelease = { app: 'coachflow', buildId: 'notice-release-two' };
clock += 300_000; poll(); await tick();
assert.equal(renderNotice().props['data-compact'], undefined, 'A different build shows the full notice');
assert.ok(button(renderNotice(), 'Позже'));
// A durable draft is not in-flight memory. Explicit preserving navigation is safe;
// normal and stale click paths remain guarded, and storage is byte-identical.
const rawDraft=JSON.stringify({dirty:true,exercises:[{weight:88}]});
storageValues.set('coachflowWorkoutRecovery:trainer:workout',rawDraft);
let preserve=button(renderNotice(),'Обновить, сохранив черновики');assert.ok(preserve&&!preserve.props.disabled);queryMutations=1;preserve.props.onClick();assert.equal(noticeReloads,2,'A stale recovery button cannot race a new React Query mutation');queryMutations=0;
const hold=deferred(), pending=sets.enqueue('preserve-race',()=>hold.promise);
preserve.props.onClick();assert.equal(noticeReloads,2,'A stale recovery button cannot race an in-flight write');
hold.resolve();await pending;
preserve=button(renderNotice(),'Обновить, сохранив черновики');preserve.props.onClick();
assert.equal(noticeReloads,3);assert.equal(storageValues.get('coachflowWorkoutRecovery:trainer:workout'),rawDraft);
assert.equal(button(renderNotice('clients',true),'Обновить, сохранив черновики'),undefined,'Live builder state cannot be reloaded');
storageValues.set('coachflowWorkoutOperation:v42:trainer:bad','{broken');assert.equal(button(renderNotice(),'Обновить, сохранив черновики'),undefined,'Malformed recovery blocks navigation');
assert.equal(button(renderNotice(),'Обновить').props.disabled,true);storageValues.clear();
for (const cleanup of cleanups) cleanup?.();
const styles = await read('src/design-system.css');
assert.match(styles, /\.cf-update-notice\[data-compact=true\] \{ position: relative;[\s\S]*?104px \+ var\(--cf-safe-bottom/,
  'Compact action stays in document flow with BottomNav/safe-area clearance');

// Actual local HTTP release handover; legacy Vercel headers are static checks, not a claim about Timeweb.
const buildRoot=process.env.COACHFLOW_PWA_TEST_BUILD??'dist';
const version = JSON.parse(await read(buildRoot+'/app-version.json'));
assert.ok(parseWebRelease(version));
for (const invalid of [null, {}, 'html', { app: 'other', buildId: version.buildId }]) assert.equal(parseWebRelease(invalid), null);
const config = JSON.parse(await read('vercel.json'));
assert.deepEqual(config.rewrites.at(-1), {source:'/(.*)',destination:'/index.html'}, 'Keep SPA fallback last');
assert(config.rewrites.every(rule=>rule.source.startsWith('/')&&rule.destination.startsWith('/')&&!rule.destination.startsWith('//')), 'Legacy Vercel routes remain same-origin; AI passthrough is permitted');
const cacheFor = path => config.headers.filter(rule => new RegExp(`^${rule.source}$`).test(path))
  .flatMap(rule => rule.headers).filter(header => header.key === 'Cache-Control').at(-1)?.value;
for (const path of ['/', '/index.html', '/?password-recovery=1']) assert.equal(cacheFor(path), 'public, max-age=0, must-revalidate');
assert.equal(cacheFor('/app-version.json'), 'no-store');
for (const ext of ['js', 'css']) assert.equal(cacheFor(`/assets/index-hash.${ext}`), 'public, max-age=31536000, immutable');
let served = version, requestHeaders, protectedEndpoint = false;
const server = createServer((req, res) => {
  requestHeaders = req.headers;
  if (protectedEndpoint && req.headers.cookie !== 'preview-test=authorized') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html>Vercel Authentication</html>');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': cacheFor('/app-version.json') });
  res.end(JSON.stringify(served));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  const origin = `http://127.0.0.1:${server.address().port}`;
  let previewCookie = false;
  const fetcher = (path, options) => {
    assert.equal(path, '/app-version.json', 'Fixed relative endpoint, no remote URL or token');
    assert.equal(new URL(path, origin).origin, origin);
    assert.equal(options.cache, 'no-store'); assert.equal(options.credentials, 'same-origin');
    assert.equal(options.headers, undefined, 'No manual cookies/auth/bypass headers in client code');
    assert.equal(options.redirect, 'error', 'Origin-authenticated release probe must not follow redirects');
    // Node fetch has no cookie jar: model an existing same-origin browser
    // deployment cookie, not an application/backend credential.
    return fetch(new URL(path, origin), { ...options,
      ...(previewCookie ? { headers: { cookie: 'preview-test=authorized' } } : {}),
    });
  };
  assert.deepEqual(await fetchWebRelease(fetcher, new AbortController().signal), version);
  served = { app: 'coachflow', buildId: 'next-test-release' };
  assert.deepEqual(await fetchWebRelease(fetcher, new AbortController().signal), served);
  assert.equal(requestHeaders.authorization, undefined); assert.equal(requestHeaders.cookie, undefined);
  protectedEndpoint = true;
  assert.equal(await fetchWebRelease(fetcher, new AbortController().signal), null, 'Expired/missing deployment auth must not create an update');
  previewCookie = true;
  assert.deepEqual(await fetchWebRelease(fetcher, new AbortController().signal), served, 'Protected Preview works with existing origin cookie');
  assert.equal(requestHeaders.cookie, 'preview-test=authorized');
  assert.equal(requestHeaders.authorization, undefined);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(fetchWebRelease(fetcher, controller.signal), error => error.name === 'AbortError');
} finally { await new Promise(resolve => server.close(resolve)); }
assert.equal(await fetchWebRelease(async () => new Response('<html>'), new AbortController().signal), null);
assert.equal(await fetchWebRelease(async () => new Response('', { status: 404 }), new AbortController().signal), null);
assert.equal(await fetchWebRelease(async () => new Response('', { status: 401 }), new AbortController().signal), null);
assert.equal(await fetchWebRelease(async () => Response.json({ app: 'other', buildId: 'test-release' }), new AbortController().signal), null);
await assert.rejects(fetchWebRelease(async () => new Response('{', { headers: { 'Content-Type': 'application/json' } }), new AbortController().signal), SyntaxError);
await assert.rejects(fetchWebRelease(async () => { throw Error('offline'); }, new AbortController().signal));
assert.match(notice, /catch(?:\s*\([^)]*\))?\s*\{[\s\S]*Offline\/old deployment/, 'Malformed/offline responses are caught without reloading');
const assets = await readdir(new URL('../'+buildRoot+'/assets/', import.meta.url));
const js = (await Promise.all(assets.filter(name=>name.endsWith('.js')).map(name=>read(buildRoot+'/assets/'+name)))).join('\n');
assert.ok(js.includes(version.buildId));
assert.ok(js.includes('https://hcmkxgdavtxeeekvucis.supabase.co'));
assert.doesNotMatch(js, /timeweb-api|VITE_API_BASE_URL/);
assert.doesNotMatch(notice + await read('src/lib/pwaSaveSafety.ts'), /(?:localStorage|sessionStorage)\.(?:setItem|removeItem|clear)\s*\(|indexedDB|caches\.delete/);
for (const event of ['visibilitychange', 'pageshow', 'online', 'focus']) assert.ok(notice.includes(event));
const progression = await read('src/components/ProgressionView.tsx');
assert.equal((progression.match(/new PwaTrackedSaveQueue/g) ?? []).length, 3);
assert.match(progression, /noteSaveQueueRef\.current\.markDirty/);
assert.match(progression, /pwaSaveSafety\.track\(`\$\{saveScope\}:save-all/);
assert.match(progression, /pwaSaveSafety\.track\(`\$\{saveScope\}:metadata/);
console.log('PASS: PWA Later/compact update, same-build deferral/new-build notice, tab-switch/unmount, queued/in-flight writes, sticky errors, safe retry/session guard, dirty notes, structural resolution, fresh click guard, successful reload, HTTP version/cache handover.');
