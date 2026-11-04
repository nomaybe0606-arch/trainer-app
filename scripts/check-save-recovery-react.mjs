import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from '../output/pro-trial-runtime/node_modules/jsdom/lib/api.js';
mkdirSync('output/save-recovery-20261104/react', { recursive: true });
const dom = new JSDOM('<div id="root"></div>', { url: 'https://test.coachflow.invalid', pretendToBeVisual: true });
for (const name of ['window', 'document', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent', 'HTMLInputElement'])
    globalThis[name] = dom.window[name];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.alert = () => { };
window.alert = () => { };
window.matchMedia = () => ({ matches: false, addEventListener() { }, removeEventListener() { } });
window.scrollTo = () => { };
const React = (await import('../output/pro-trial-runtime/node_modules/react/index.js')).default, { act } = React;
const { createRoot } = await import('../output/pro-trial-runtime/node_modules/react-dom/client.js');
const { Simulate } = await import('../output/pro-trial-runtime/node_modules/react-dom/test-utils.js');
const clone = value => structuredClone(value), db = new Map(), alerts = [];
globalThis.alert = m => alerts.push(m);
const library = { id: 'lib1', name: 'Жим лёжа', muscle_group: 'Грудь', category: 'Грудь', equipment: 'Штанга', variation_type: 'grip_width', is_custom: false };
for (const id of ['a', 'b', 'c', 'd'])
    db.set(id, { id, client_id: 'client-' + id, trainer_id: 'fixture', name: 'Workout ' + id, status: 'planned', template_id: null, scheduled_date: '2026-10-15', scheduled_time: null, updated_at: '2026-10-15T10:00:00Z', workout_exercises: [{ id: 'ex-' + id, exercise_id: 'lib1', order_index: 0, notes: '', rest_seconds: 90, group_slot_id: null, continuation_index: 0, round_offset: 0, group_slot: null, exercise: library, workout_exercise_sets: [{ id: 'set-' + id, workout_exercise_id: 'ex-' + id, set_number: 1, weight: 10, reps: 10, rpe: null, variation_value: null, completed: false }] }] });
db.get('a').workout_exercises = [];
db.get('c').workout_exercises = [];
for (const w of db.values())
    w.edit_revision = 'r0';
const clients = [...db.values()].map(w => ({ id: w.client_id, first_name: 'Client', last_name: w.id, access_locked: false })), libraryList = [library], empty = [];
let count = 0;
const locate = id => [...db.values()].flatMap(w => w.workout_exercises).flatMap(e => e.workout_exercise_sets).find(s => s.id === id);
const service = {
    beginWorkouts: async () => ({ server_now: new Date().toISOString(), completion_deadlines: {} }),
    readWorkoutEditSnapshot: async (id) => clone(db.get(id))
};
const supabase = { from: table => {
        let ids = [];
        const query = { select() { return query; }, eq() { return query; }, in(key, value) { ids = value; return query; }, order() { return query; }, then(resolve) {
                const rows = table === 'workouts' ? [...db.values()].filter(workout => !ids.length || ids.includes(workout.id)).map(workout => ({ ...workout, client: clients.find(client => client.id === workout.client_id) })) : [];
                return Promise.resolve({ data: rows, error: null }).then(resolve);
            } };
        return query;
    } };
globalThis.__saveRecoveryFixture = { service, supabase, clients, libraryList, empty, client: id => clients.find(client => client.id === id), fetchWorkout: async (id) => clone(db.get(id)) };
let loseReply = false, loseBeforeSend = false, failFullSave = false;
const committedOps = new Map();
const writeTransport = async (op) => {
    if (loseBeforeSend) {
        loseBeforeSend = false;
        throw TypeError('offline before send');
    }
    const w = db.get(op.workoutId);
    if (committedOps.has(op.operationId))
        return { ...clone(committedOps.get(op.operationId)), replayed: true, snapshot: clone(w) };
    if (w.edit_revision !== op.expectedRevision)
        throw Object.assign(Error('stale'), { code: 'PT409', status: 409 });
    if (op.command === 'patch_set')
        Object.assign(locate(op.payload.set_id), { [op.payload.field]: op.payload.value });
    else if (op.command === 'snapshot') {
        if (failFullSave) {
            failFullSave = false;
            throw Object.assign(Error('Injected full save rejection'), { code: '23514', status: 400 });
        }
        for (const row of op.payload.sets)
            Object.assign(locate(row.id), row);
        for (const row of op.payload.notes)
            w.workout_exercises.find(e => e.id === row.id).notes = row.notes;
        if (op.payload.finish)
            w.status = 'completed';
    }
    else if (op.command === 'append_exercise') {
        const id = 'added-' + (++count);
        w.workout_exercises.push({ id, exercise_id: op.payload.exercise_id, exercise: library, order_index: w.workout_exercises.length, notes: '', rest_seconds: 90, group_slot_id: null, continuation_index: 0, round_offset: 0, group_slot: null, workout_exercise_sets: [1, 2, 3].map(n => ({ id: id + '-set-' + n, workout_exercise_id: id, set_number: n, weight: 0, reps: op.payload.reps ?? 10, rpe: null, variation_value: null, completed: false })) });
    }
    else if (op.command === 'reorder') {
        w.workout_exercises = op.payload.ids.map(id => w.workout_exercises.find(e => e.id === id));
    }
    else
        throw Error('Unexpected fixture command');
    w.edit_revision = 'mvcc' + (++count);
    const receipt = { workout_id: w.id, operation_id: op.operationId, applied_revision: w.edit_revision, replayed: false, result: op.command === 'append_exercise' ? { exercise_id: w.workout_exercises.at(-1).id } : {}, snapshot: clone(w) };
    committedOps.set(op.operationId, clone(receipt));
    if (loseReply) {
        loseReply = false;
        throw TypeError('Lost after commit');
    }
    return receipt;
};
service.updateWorkoutSetValue = async (id, field, value, session) => { const ex = session.baseline.workout_exercises.find(e => e.workout_exercise_sets.some(s => s.id === id)); await session.execute('patch_set', { set_id: id, exercise_id: ex.id, field, value }, writeTransport); };
service.resolveWorkoutPending = session => session.retryPending(writeTransport);
service.addWorkoutExerciseToPlan = async (workoutId, exerciseId, index, options, session) => {
    const receipt = await session.execute('append_exercise', { exercise_id: exerciseId, ...options }, writeTransport);
    const row = receipt.snapshot.workout_exercises.find(ex => ex.id === receipt.result.exercise_id);
    return { ...row, sets: row.workout_exercise_sets };
};
const contents = `export {pwaSaveSafety} from './src/lib/pwaSaveSafety';export {getUpdateSafety} from './src/lib/updateSafety';export {default as Progression} from './src/components/ProgressionView';export {QueryClient,QueryClientProvider} from '@tanstack/react-query';`;
const mocks = { supabase: `export const supabase=globalThis.__saveRecoveryFixture.supabase;export const getTrainerId=()=> 'fixture';export const ensureTrainerProfile=async()=>{};export const captureTrainerIdentity=()=>({trainerId:'fixture',epoch:1});export const isTrainerIdentityCurrent=i=>i.trainerId==='fixture'&&i.epoch===1;`, hooks: `const m=globalThis.__saveRecoveryFixture;export const useClient=id=>({client:m.client(id)});export const useClients=()=>({clients:m.clients});export const useExercises=()=>({exercises:m.libraryList,hiddenExercises:m.empty,loading:false,reload(){},showExercise(){}});export const clientWorkoutsQueryKey=(...x)=>['workouts',...x];export const dashboardDayWorkoutsQueryKey=(...x)=>['day',...x];export const dashboardMonthWorkoutsQueryKey=(...x)=>['month',...x];export const scheduleSlotsQueryKey=(...x)=>['slots',...x];`, workoutService: ['beginWorkouts', 'readWorkoutEditSnapshot', 'addWorkoutExerciseToPlan', 'addWorkoutSet', 'deleteWorkoutSet', 'reorderWorkoutExercises', 'replaceRemainingWorkoutExerciseSets', 'replaceWorkoutExercise', 'rescheduleWorkout', 'saveWorkoutPlan', 'saveWorkoutSnapshot', 'updateWorkoutExerciseNote', 'updateWorkoutSetValue', 'resolveWorkoutPending'].map(k => `export const ${k}=(...a)=>globalThis.__saveRecoveryFixture.service.${k}(...a);`).join('\n'), workoutDetail: `export const loadWorkoutDetail=(t,id)=>globalThis.__saveRecoveryFixture.fetchWorkout(id);export const workoutDetailQueryKey=(t,id)=>['workouts',t,'detail',id];export const workoutDetailQueryOptions=(t,id)=>({queryKey:workoutDetailQueryKey(t,id),queryFn:()=>globalThis.__saveRecoveryFixture.fetchWorkout(id),staleTime:0,retry:false});`, exerciseHistoryService: `export const loadLatestExercisePerformances=async()=>({});export const loadLatestExercisePerformance=async()=>globalThis.__saveRecoveryFixture.history?.()??null;`, useAndroidBack: `export const useAndroidBack=()=>{};`, useVisualViewportStyle: `export const useVisualViewportStyle=()=>({});export const useKeyboardAwareSheetScroll=()=>({});`, preferences: `export const usePreferences=()=>({theme:'light',accentTheme:'standard',language:'ru'});` };
const bundle = await build({ stdin: { contents, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, format: 'esm', platform: 'node', mainFields: ['module', 'main'], jsx: 'automatic', plugins: [{ name: 'test-boundaries', setup(b) {
    if (process.argv.includes('--before')) b.onLoad({filter: /(?:ProgressionView|WorkoutConflictNotice)\.tsx$/}, args => ({contents:readFileSync('output/save-recovery-20261104/before/'+args.path.split(/[\\/]/).at(-1),'utf8'),loader:'tsx'}));
    b.onResolve({ filter: /^react-dom$/ }, () => ({ path: pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react-dom/index.js')).href, external: true })); b.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, a => ({ path: pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react', a.path === 'react' ? 'index.js' : 'jsx-runtime.js')).href, external: true })); b.onResolve({ filter: /\/(supabase|hooks|workoutService|workoutDetail|exerciseHistoryService|useAndroidBack|useVisualViewportStyle|preferences|preferencesContext)$/ }, a => ({ path: a.path.split('/').at(-1), namespace: 'mock' })); b.onResolve({ filter: /\/PreviousWorkoutsStrip$/ }, () => ({ path: 'previous', namespace: 'mock' })); b.onResolve({ filter: /\/(ExerciseHistorySheet|ExerciseReplacementModal|SimilarExerciseField)$/ }, a => ({ path: 'empty', namespace: 'mock' })); b.onLoad({ filter: /.*/, namespace: 'mock' }, a => ({ contents: a.path === 'empty' ? 'export default function Empty(){return null;}' : a.path === 'previous' ? 'export default function Previous(){return null;}' : mocks[a.path === 'preferencesContext' ? 'preferences' : a.path], loader: 'js' })); } }] });
writeFileSync('output/save-recovery-20261104/react/progression-test.mjs', bundle.outputFiles[0].text);
const m = await import(pathToFileURL(resolve('output/save-recovery-20261104/react/progression-test.mjs')).href + '?t=' + Date.now());
const participant = id => ({ workoutId: id, clientId: 'client-' + id, clientName: 'Client ' + id, workoutName: 'Workout ' + id, scheduledDate: '2026-10-15', scheduledTime: null });
sessionStorage.setItem('coachflowParallelWorkoutGroups:fixture', JSON.stringify([{ id: 'group-ab', participants: ['a', 'b'].map(participant) }, { id: 'group-cd', participants: ['c', 'd'].map(participant) }]));
const cache = new m.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } }), root = createRoot(document.getElementById('root'));
let current = 'a';
const navigations = [];
const onNavigate = (screen, data) => {
    navigations.push({screen,data});
    if (screen === 'progression') {
        current = data.workoutId;
        root.render(view());
    }
};
function view() { return React.createElement(m.QueryClientProvider, { client: cache }, React.createElement(m.Progression, { key: current, workoutId: current, clientId: 'client-' + current, onNavigate })); }
const settle = async (ms = 60) => act(async () => { await new Promise(r => setTimeout(r, ms)); });
const show = async (id) => { current = id; await act(async () => root.render(view())); await settle(); await settle(); };
const button = text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text);
const click = async (b) => { assert(b, 'Missing button'); await act(async () => b.click()); await settle(); };
const expand = () => [...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Жим лёжа'));
const change = async (value, index = 0) => { const inputs = [...document.querySelectorAll('input[placeholder="Вес"]')]; assert(inputs[index]); await act(async () => Simulate.change(inputs[index], { target: { value: String(value) } })); await settle(); };
service.saveWorkoutSnapshot = async (sets, notes, finish, session) => session.execute('snapshot', { sets, notes, finish }, writeTransport);
service.reorderWorkoutExercises = async (ids, session) => session.execute('reorder', { ids }, writeTransport);
const results = [], check = (condition, label) => {
    results.push({ label, status: condition ? 'PASS' : 'FAIL' });
    if (!condition && !process.argv.includes('--before') && !process.argv.includes('--exit-before'))
        assert(condition, label);
};
try {
    await show('b');
    await click(expand());
    loseReply = true;
    await change(18);
    await change(19);
    check(locate('set-b').weight === 18 && document.querySelector('input[placeholder="Вес"]').value === '19', 'Fixture reproduces committed older input and newer retained local value');
    const retryButton = () => button('Повторить сохранение') ?? button('Проверить исход запроса');
    await click(retryButton());
    check(locate('set-b').weight === 19 && !document.body.textContent.includes('Не сохранено'), 'One recovery action persists latest edits after acknowledging lost response');
    if (process.argv.includes('--before')) {
        writeFileSync('output/save-recovery-20261104/before-recovery.json', JSON.stringify({ results }, null, 2));
    }
    else {
        loseReply = true;
        await change(20);
        await change(19);
        await click(retryButton());
        check(locate('set-b').weight === 19 && document.querySelector('input[placeholder="Вес"]').value === '19', 'Undo to baseline during unknown write is retained and saved');
        loseBeforeSend = true;
        await change(21);
        await change(22);
        await click(retryButton());
        check(locate('set-b').weight === 22 && !document.body.textContent.includes('Не сохранено'), 'Before-send outage recovers exact original request then latest values');
        loseReply = true;
        await change(23);
        await change(24);
        await act(async () => { window.dispatchEvent(new Event('online')); await new Promise(r => setTimeout(r, 100)); });
        await settle();
        check(locate('set-b').weight === 24 && !document.body.textContent.includes('Не сохранено'), 'Online event restores latest values automatically using the original operation');
        db.get('b').workout_exercises[0].workout_exercise_sets[0].weight = 99;
        db.get('b').edit_revision = 'external';
        await change(77);
        await click(button('Посмотреть изменения') ?? button('Сверить с сервером'));
        failFullSave = true;
        await click(button('Сохранить мои изменения') ?? button('Сохранить проверенные правки'));
        check(!!document.querySelector('[role="dialog"]') && document.body.textContent.includes('Не удалось'), 'Rejected reviewed save keeps review open with visible failure');
        check(locate('set-b').weight === 99 && document.querySelector('input[placeholder="Вес"]').value === '77', 'Review failure preserves actual server data and local input');
        await click(button('Сохранить мои изменения') ?? button('Сохранить проверенные правки'));
        check(!document.querySelector('[role="dialog"]') && locate('set-b').weight === 77, 'Explicit retry confirms reviewed local values before closing review');
        await show('a');
        await show('b');
        check(locate('set-b').weight === 77 && !document.body.textContent.includes('Не сохранено'), 'Second workout and reopen preserve successful recovery');
        let releaseHistory;
        globalThis.__saveRecoveryFixture.history = () => new Promise(resolve => { releaseHistory = resolve; });
        await click(button('Добавить упражнение'));
        await click([...document.querySelector('input[placeholder="Поиск упражнений..."]').closest('.fixed').querySelectorAll('button')].find(row => row.textContent.includes('Жим лёжа')));
        check(db.get('b').workout_exercises.length === 2 && !document.querySelector('input[placeholder="Поиск упражнений..."]') && !document.body.textContent.includes('Не сохранено'), 'Committed exercise appears and save completes while optional history is delayed');
        const added = db.get('b').workout_exercises.at(-1);
        await change(31);
        await act(async () => releaseHistory({ lastWeight: 99, lastReps: 5, variations: [] }));
        await settle();
        check(added.workout_exercise_sets[0].weight === 31 && document.querySelector('input[placeholder="Вес"]').value === '31', 'Late history hints preserve newly entered and saved set values');
        globalThis.__saveRecoveryFixture.history = async () => null;
        loseReply = true;
        await click(button('Добавить упражнение'));
        await click([...document.querySelector('input[placeholder="Поиск упражнений..."]').closest('.fixed').querySelectorAll('button')].find(row => row.textContent.includes('Жим лёжа')));
        check(db.get('b').workout_exercises.length === 3 && document.body.textContent.includes('Не сохранено'), 'Lost response after structural addition retains an unresolved operation');
        await click(retryButton());
        check(db.get('b').workout_exercises.length === 3 && !document.body.textContent.includes('Не сохранено'), 'Structural recovery adopts the exact added exercise without duplicating it');
        await show('d');
        await click(expand());
        loseReply = true;
        await change(18);
        await act(async () => Simulate.change(document.querySelector('input[placeholder="Повт"]'), {target:{value:'15'}}));
        await settle();
        await click(document.querySelector('button[aria-label="Отметить выполненным, подход 1"]'));
        check(locate('set-d').reps===10&&!locate('set-d').completed&&document.querySelector('input[placeholder="Повт"]').value==='15','Second client retains repetitions and completion entered after a lost response');
        await click(retryButton());
        check(locate('set-d').reps===15&&locate('set-d').completed&&!document.body.textContent.includes('Не сохранено'),'One retry confirms all latest set fields for the second client');
        await show('a');
        db.get('d').status='completed';db.get('d').edit_revision='completed-exit';
        await show('d');
        check(document.body.textContent.includes('Результаты')&&!document.body.textContent.includes('Не сохранено'),'Completed workout reopens with confirmed persisted values');
        const originalFetch=globalThis.__saveRecoveryFixture.fetchWorkout;
        const reads=[];
        globalThis.__saveRecoveryFixture.fetchWorkout=id=>new Promise(resolve=>reads.push(()=>resolve(clone(db.get(id)))));
        const back=()=>document.querySelector('button svg.lucide-arrow-left').closest('button');
        const alertsBefore=alerts.length,navigationBefore=navigations.length;
        await act(async()=>{back().click();back().click();});await settle();
        globalThis.__saveRecoveryFixture.fetchWorkout=originalFetch;
        await act(async()=>reads.toReversed().forEach(resolve=>resolve()));await settle();
        check(reads.length===1,'Repeated back taps share one exit validation');
        check(alerts.length===alertsBefore&&navigations.length===navigationBefore+1,'Confirmed completed workout exits once without a contradictory unsaved alert');
        db.get('d').workout_exercises[0].workout_exercise_sets[0].weight=99;db.get('d').edit_revision='foreign-exit-change';
        const beforeConflictNavigation=navigations.length,beforeConflictAlerts=alerts.length;
        await click(back());
        check(document.body.textContent.includes('Не сохранено')&&navigations.length===beforeConflictNavigation&&alerts.length===beforeConflictAlerts,'Real exit conflict stays open with a visible unconfirmed status and no blocking native alert');
        writeFileSync(process.argv.includes('--exit-before')?'output/workout-exit-20261104/before.json':'output/save-recovery-20261104/after-recovery.json', JSON.stringify({ results }, null, 2));
    }
    console.log(JSON.stringify(results, null, 2));
}
finally {
    await act(async () => root.unmount());
    cache.clear();
    dom.window.close();
}
