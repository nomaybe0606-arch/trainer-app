import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from '../output/pro-trial-runtime/node_modules/jsdom/lib/api.js';

// Local React integration: real profile, dashboard, hooks, service and edit-session.
// Only backend responses and device integrations are fixtures. No network access.
process.env.TZ = 'Europe/Moscow';
const RealDate = Date;
let now = '2026-11-19T21:30:00Z';
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return new RealDate(now).getTime(); }
};
const dom = new JSDOM('<div id="root"></div>', { url: 'https://coachflow.invalid', pretendToBeVisual: true });
for (const name of ['window', 'document', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent']) globalThis[name] = dom.window[name];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const alerts = [], routes = [], calls = [], rows = new Map(), receipts = new Map(), checks = [];
globalThis.alert = message => alerts.push(message);
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.scrollTo = () => {};
let mode = 'ok', release, trainer = 'fixture';
const client = { id: 'client', trainer_id: 'fixture', first_name: 'Анна', last_name: 'Тест', access_locked: false, color_label: null };
const clone = value => structuredClone(value);
const resultRows = (table, filters) => (table === 'workouts' ? [...rows.values()].map(w => ({ ...w, client })) : [])
  .filter(row => filters.every(f => f(row)));
const sdk = {
  from(table) {
    const filters = [];
    const query = {
      select() { return query; }, order() { return query; }, limit() { return query; }, or() { return query; },
      eq(key, value) { filters.push(row => row[key] === value); return query; },
      neq(key, value) { filters.push(row => row[key] !== value); return query; },
      in(key, values) { filters.push(row => values.includes(row[key])); return query; },
      gte(key, value) { filters.push(row => row[key] >= value); return query; },
      lte(key, value) { filters.push(row => row[key] <= value); return query; },
      async maybeSingle() { return { data: clone(resultRows(table, filters)[0] ?? null), error: null }; },
      then(resolve) { return Promise.resolve({ data: clone(resultRows(table, filters)), error: null }).then(resolve); },
    };
    return query;
  },
  rpc(name, args) {
    const run = async () => {
      if (name === 'get_workout_edit_snapshot') return { data: clone(rows.get(args.p_workout_id)), error: null };
      calls.push({ name, args: clone(args) });
      assert.equal(name, 'mutate_workout_atomic');
      if (mode === 'hold') await new Promise(resolve => { release = resolve; });
      if (mode === 'deny') return { error: { code: '42501', message: 'Workout access unavailable' }, status: 403 };
      const previous = receipts.get(args.p_operation_id);
      if (previous) return { data: { ...clone(previous), replayed: true }, error: null };
      const p = args.p_payload;
      let w;
      if (args.p_workout_id === null) {
        assert.equal(args.p_command, 'plan');
        w = { id: 'workout-' + (rows.size + 1), trainer_id: trainer, client_id: p.client_id, name: p.name, template_id: null,
          status: 'scheduled', scheduled_date: p.scheduled_date, scheduled_time: p.scheduled_time, workout_exercises: [], edit_revision: 'r0' };
        rows.set(w.id, w);
      } else {
        w = rows.get(args.p_workout_id);
        assert.equal(args.p_expected_revision, w.edit_revision);
        if (args.p_command === 'delete_workout') {
          rows.delete(w.id);
          const receipt = { workout_id: w.id, operation_id: args.p_operation_id, deleted: true, applied_revision: null, replayed: false, result: {}, snapshot: null };
          receipts.set(args.p_operation_id, receipt);
          return { data: receipt, error: null };
        }
        else if (args.p_command === 'reschedule') Object.assign(w, { scheduled_date: p.scheduled_date, scheduled_time: p.scheduled_time });
        else if (args.p_command === 'append_exercise') w.workout_exercises.push({ id: 'exercise', exercise_id: p.exercise_id,
          notes: '', workout_exercise_sets: [{ id: 'set', set_number: 1, weight: 0, reps: p.reps, completed: false, rpe: null, variation_value: null }] });
        else if (args.p_command === 'patch_set') w.workout_exercises[0].workout_exercise_sets[0][p.field] = p.value;
        else assert.fail('Unexpected command ' + args.p_command);
        w.edit_revision += '-next';
      }
      const receipt = { workout_id: w.id, operation_id: args.p_operation_id, applied_revision: w.edit_revision, replayed: false, result: { exercise_id: 'exercise' }, snapshot: clone(w) };
      receipts.set(args.p_operation_id, receipt);
      if (mode === 'lost') throw Error('Injected lost response after commit');
      return { data: receipt, error: null };
    };
    return { abortSignal: run };
  },
};
globalThis.__quickFixture = { sdk, client, trainer: () => trainer };
const out = resolve('output/client-quick-workout-20261119');
mkdirSync(out, { recursive: true });
const bundle = await build({
  stdin: { contents: "export {default as Profile} from './src/components/ClientProfile'; export {default as Dashboard} from './src/components/Dashboard'; export * from './src/lib/workoutService'; export {WorkoutEditSession} from './src/lib/workoutEditSession'; export * from './src/lib/hooks'; export {QueryClient,QueryClientProvider} from '@tanstack/react-query';", resolveDir: process.cwd() },
  bundle: true, write: false, format: 'esm', platform: 'node', mainFields: ['module', 'main'], jsx: 'automatic',
  define: { __COACHFLOW_BUILD_ID__: '"local-test"' },
  plugins: [{ name: 'local-fixtures', setup(b) {
    b.onResolve({ filter: /^react-dom$/ }, () => ({ path: pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react-dom/index.js')).href, external: true }));
    b.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, a => ({ path: pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react', a.path === 'react' ? 'index.js' : 'jsx-runtime.js')).href, external: true }));
    b.onResolve({ filter: /(?:^|\/)(supabase|clientAccess|diagnostics|preferencesContext|nativeRuntime|entitlementAccess)$/ }, a => ({ path: a.path.split('/').at(-1), namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: {
      supabase: "const f=globalThis.__quickFixture; export const supabase=f.sdk; export const getTrainerId=f.trainer; export const captureTrainerIdentity=()=>({trainerId:f.trainer()}); export const isTrainerIdentityCurrent=id=>id.trainerId===f.trainer(); export const assertTrainerIdentityCurrent=id=>{if(!isTrainerIdentityCurrent(id))throw Error('Identity changed');}; export const removeTrainerIdentityScopedStorage=()=>{}; export const writeTrainerIdentityScopedStorage=()=>{}; export const ensureTrainerProfile=async()=>{}; export const getTrainerProfile=async()=>({id:f.trainer(),first_name:'Тренер'});",
      clientAccess: 'export const listAccessibleClients=async()=>[globalThis.__quickFixture.client]; export const getAccessibleClient=async()=>globalThis.__quickFixture.client;',
      diagnostics: 'export const recordSafeError=()=>{};',
      preferencesContext: "export const usePreferences=()=>({language:'ru',theme:'light'});",
      nativeRuntime: 'export const getNativeRuntime=()=>null;',
      entitlementAccess: 'export const loadEntitlement=async()=>null;',
    }[a.path], loader: 'js' }));
  } }],
});
writeFileSync(resolve(out, 'ui.mjs'), bundle.outputFiles[0].text);
const m = await import(pathToFileURL(resolve(out, 'ui.mjs')));
const React = (await import('../output/pro-trial-runtime/node_modules/react/index.js')).default;
const { act } = React;
const { createRoot } = await import('../output/pro-trial-runtime/node_modules/react-dom/client.js');
const cache = new m.QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const root = createRoot(document.getElementById('root'));
const onNavigate = (screen, data) => routes.push({ screen, data });
let renderCount = 0;
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 40)); });
const show = async (component = m.Profile) => {
  await act(async () => root.render(React.createElement(m.QueryClientProvider, { client: cache }, React.createElement(component, { key: ++renderCount, clientId: client.id, onNavigate }))));
  await settle(); await settle();
};
const button = text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text);
const click = async b => { assert(b, 'Button must exist'); await act(async () => b.click()); await settle(); };
const check = (condition, label) => { assert(condition, label); checks.push(label); };
try {
  await show();
  await click(button('Создать'));
  check(routes.at(-1).screen === 'workout-builder' && routes.at(-1).data.clientId === client.id && !calls.length, 'Next-workout Create opens builder without creating a row');
  const dayKey = m.dashboardDayWorkoutsQueryKey(trainer, '2026-11-20');
  const monthKey = m.dashboardMonthWorkoutsQueryKey(trainer, '2026-11');
  const slotsKey = m.scheduleSlotsQueryKey(trainer, client.id);
  for (const key of [dayKey, monthKey, slotsKey]) cache.setQueryData(key, []);
  mode = 'hold';
  const quick = button('Новая тренировка');
  await act(async () => { quick.click(); quick.click(); });
  await settle();
  check(calls.length === 1 && quick.disabled, 'Synchronous double click sends only one RPC and disables button');
  mode = 'ok'; await act(async () => release()); await settle();
  const created = rows.get(routes.at(-1).data.workoutId);
  check(created.client_id === client.id && created.scheduled_date === '2026-11-20' && created.scheduled_time === null && created.status === 'scheduled', 'Quick create uses local calendar day across UTC midnight, selected client and genuine null time');
  check(routes.at(-1).screen === 'progression' && routes.at(-1).data.returnTo === 'client', 'Confirmed creation opens existing workout editor with client return route');
  check([dayKey, monthKey, slotsKey].every(key => cache.getQueryState(key).isInvalidated), 'Creation invalidates cached day, month and schedule slots');
  await show();
  check(document.body.textContent.includes('2026-11-20') && document.body.textContent.includes('Тренировка'), 'Created workout is visible in actual client profile');
  await show(m.Dashboard);
  check(document.body.textContent.includes('Анна') && document.body.textContent.includes('--:--') && !document.body.textContent.includes('00:00'), 'Actual dashboard shows created workout with no assigned time');
  const session = new m.WorkoutEditSession(trainer, created.id);
  session.acceptServer(clone(created));
  await m.addWorkoutExerciseToPlan(created.id, 'library', 0, undefined, session);
  await m.updateWorkoutSetValue('set', 'weight', 45, session);
  await cache.invalidateQueries();
  await show();
  await click(document.querySelector('button[title="Изменить дату и время"]'));
  await click(document.querySelector('button[aria-label^="Дата тренировки:"]'));
  await click(button('21'));
  await click(button('Сохранить'));
  check(created.scheduled_date === '2026-11-21' && created.scheduled_time === null && created.workout_exercises[0].workout_exercise_sets[0].weight === 45, 'Existing profile date editor and versioned writes preserve exercise values and absent time');
  await show(m.Dashboard);
  check(!document.body.textContent.includes('Анна'), 'Date change removes workout from previous dashboard day');
  sessionStorage.setItem('coachflowDashboardDate:fixture', '2026-11-21');
  await show(m.Dashboard);
  check(document.body.textContent.includes('Анна'), 'Rescheduled workout appears on new dashboard day');
  await show();
  const beforeOffline = calls.length;
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
  await click(button('Новая тренировка'));
  check(calls.length === beforeOffline && alerts.at(-1).includes('интернет'), 'Known offline click sends no write and explains retry');
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  mode = 'lost'; await click(button('Новая тренировка'));
  const lost = calls.at(-1), countAfterLost = rows.size;
  check(alerts.at(-1).includes('исходный запрос') && localStorage.getItem('coachflowWorkoutAction:fixture:schedule:client:quick'), 'Lost response retains original operation and does not claim successful creation');
  now = '2026-11-21T21:30:00Z';
  mode = 'ok'; await show(); await click(button('Новая тренировка'));
  check(rows.size === countAfterLost && calls.at(-1).args.p_operation_id === lost.args.p_operation_id && calls.at(-1).args.p_payload.scheduled_date === lost.args.p_payload.scheduled_date, 'Remount and midnight retry confirm same original operation without a duplicate or date substitution');
  const beforeDenial = rows.size, beforeRoutes = routes.length;
  mode = 'deny'; await show(); await click(button('Новая тренировка'));
  check(rows.size === beforeDenial && routes.length === beforeRoutes && alerts.at(-1).includes('тариф'), 'Server access denial creates no row and opens no editor');
  now = '2026-11-22T21:30:00Z'; mode = 'ok';
  await click(button('Новая тренировка'));
  check(rows.get(routes.at(-1).data.workoutId).scheduled_date === '2026-11-23', 'A definitely rejected request does not force an old date when access is later restored');
  const timedId = await m.scheduleEmptyWorkout(client.id, '2026-11-24', '09:00');
  check(rows.get(timedId).scheduled_time === '09:00:00', 'Existing dashboard scheduling still stores the selected time');
  // Client-profile regressions: real hooks, confirmation, service, CAS and cache.
  mode = 'ok';
  rows.get(timedId).name = 'Scheduled fixture';
  const completed = { ...clone(created), id: 'completed', name: 'Completed fixture', status: 'completed', completed_at: '2026-11-20T10:00:00Z' };
  const draft = { ...clone(created), id: 'draft', name: 'Draft fixture', status: 'draft' };
  rows.set(completed.id, completed); rows.set(draft.id, draft);
  rows.set('foreign', { ...clone(created), id: 'foreign', client_id: 'other-client', name: 'Foreign client fixture' });
  await cache.invalidateQueries(); await show();
  const historyToggle = () => document.querySelector('[aria-controls="client-workout-history"]');
  check(historyToggle() && historyToggle().getAttribute('aria-expanded') === 'false' && !document.getElementById('client-workout-history'), 'History has a single immediately accessible header toggle and starts collapsed');
  await click(historyToggle());
  check(document.getElementById('client-workout-history') && !document.body.textContent.includes('Foreign client fixture'), 'Expanded history includes current client only');
  const targetRow = name => [...document.querySelectorAll('.cf-swipe-shell')].find(row => row.textContent.includes(name));
  const requestDelete = name => click(targetRow(name).querySelector('.cf-swipe-foreground button[aria-label="Удалить тренировку"]'));
  const confirmDelete = () => [...document.querySelector('[role="dialog"]').querySelectorAll('button')].find(b => b.textContent === 'Удалить тренировку');
  const beforeDelete = calls.length;
  await requestDelete(completed.name);
  check(document.querySelector('[role="dialog"]')?.parentElement.parentElement === document.body && calls.length === beforeDelete, 'Completed workout delete opens a body portal and sends no write before confirmation');
  await click(button('Отмена'));
  check(rows.has(completed.id) && historyToggle().getAttribute('aria-expanded') === 'true' && calls.length === beforeDelete, 'Cancellation preserves completed workout and expanded history');
  await requestDelete(completed.name);
  const alertsBeforeDenial = alerts.length;
  mode = 'deny'; await click(confirmDelete());
  check(rows.has(completed.id) && document.querySelector('[role="dialog"]') && alerts.length > alertsBeforeDenial, 'Server denial retains data, leaves retry available, and reports the error');
  mode = 'hold'; const deletingButton = confirmDelete(); const beforeDouble = calls.length;
  await act(async () => { deletingButton.click(); deletingButton.click(); }); await settle();
  check(calls.length === beforeDouble + 1 && deletingButton.disabled, 'Duplicate confirmation produces one existing delete RPC while pending');
  mode = 'ok'; await act(async () => release()); await settle(); await settle();
  check(!rows.has(completed.id) && !targetRow(completed.name) && !document.querySelector('[role="dialog"]'), 'Successful confirmed delete removes completed workout from every profile list');
  check([dayKey, monthKey, slotsKey].every(key => cache.getQueryState(key).isInvalidated), 'Deletion invalidates day, month calendar and schedule slots');
  await requestDelete(draft.name); await click(confirmDelete());
  check(!rows.has(draft.id) && rows.has('foreign'), 'Draft deletion shares the same operation without deleting another client workout');
  await click(historyToggle()); check(!document.getElementById('client-workout-history'), 'Header collapse hides the entire long history');
  await click(historyToggle()); check(document.getElementById('client-workout-history'), 'Header reopens the remaining history');
  await click([...document.querySelectorAll('button')].find(b => b.textContent.includes('План')));
  await requestDelete('Scheduled fixture');
  check(document.body.textContent.includes('Запланированные тренировки') && document.querySelector('[role="dialog"]')?.parentElement.parentElement === document.body, 'Scheduled-list confirmation is outside the underlying modal');
  const beforeIdentitySwitch = calls.length; trainer = 'other';
  await click(confirmDelete());
  check(calls.length === beforeIdentitySwitch && rows.has(timedId), 'Trainer switch blocks stale confirmation before any delete request');
  trainer = 'fixture'; await click(confirmDelete());
  check(!rows.has(timedId) && rows.has('foreign'), 'Scheduled workout deletion updates its open list and leaves foreign data intact');
  console.log('Client quick workout checks PASS:', checks.length);
} finally {
  writeFileSync(resolve(out, 'results.json'), JSON.stringify({ checks, backend: 'mocked; real React/hooks/service/session', productionTouched: false }, null, 2));
  await act(async () => root.unmount()); cache.clear(); dom.window.close(); globalThis.Date = RealDate;
}
