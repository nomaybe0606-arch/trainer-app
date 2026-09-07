import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const projectRef = 'wawvjwniavdmnzyozlbj';
const forbiddenProductionRef = 'hcmkxgdavtxeeekvucis';
const url = `https://${projectRef}.supabase.co`;

let input = '';
for await (const chunk of process.stdin) input += chunk;
const keys = JSON.parse(input);
const anonKey = keys.find(key => key.name === 'anon')?.api_key;
const serviceKey = keys.find(key => key.name === 'service_role')?.api_key;
if (!anonKey || !serviceKey || url.includes(forbiddenProductionRef)) {
  throw new Error('Disposable identity/API-key gate failed');
}

const timedFetch = (input, init = {}) => fetch(input, {
  ...init,
  signal: init.signal ?? AbortSignal.timeout(45_000),
});
const options = {
  auth: { autoRefreshToken: false, persistSession: false },
  global: { fetch: timedFetch },
};
const admin = createClient(url, serviceKey, options);
const userIds = [];
const fixtureIds = [];
const results = [];
let report;
let cleanup = { passed: false };
const runId = Date.now().toString(36);
const password = `M32-${randomUUID()}!aA9`;

const check = (condition, scenario, details = {}) => {
  if (!condition) throw new Error(`${scenario}: ${JSON.stringify(details)}`);
  results.push({ scenario, passed: true, ...details });
};

const must = async (promise, label) => {
  const result = await promise;
  if (result.error) throw new Error(`${label}: ${result.error.code ?? ''} ${result.error.message}`);
  return result.data;
};

const mustFail = async (promise, label) => {
  const result = await promise;
  if (!result.error) throw new Error(`${label}: expected failure`);
  results.push({ scenario: label, passed: true, error_code: result.error.code ?? null });
  return result.error;
};

const snapshot = async workoutId => {
  const workouts = await must(admin.from('workouts').select('*').eq('id', workoutId), 'snapshot workout');
  const exercises = await must(admin.from('workout_exercises').select('*').eq('workout_id', workoutId).order('order_index'), 'snapshot exercises');
  const ids = exercises.map(row => row.id);
  const sets = ids.length
    ? await must(admin.from('workout_exercise_sets').select('*').in('workout_exercise_id', ids).order('workout_exercise_id').order('set_number'), 'snapshot sets')
    : [];
  return { workouts, exercises, sets };
};

const rpcSave = (client, args) => client.rpc('save_workout_plan_atomic', args);

try {
  console.error('[m32] disposable credentials accepted');
  const priorUsers = await must(
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    'list prior harness users',
  );
  const staleUsers = priorUsers.users.filter(user =>
    /^m32-[ab]-[a-z0-9]+@coachflow\.invalid$/.test(user.email ?? '')
  );
  for (const user of staleUsers) {
    await must(admin.from('clients').delete().eq('trainer_id', user.id), 'cleanup stale clients');
    await must(admin.from('exercise_library').delete().eq('trainer_id', user.id), 'cleanup stale exercises');
    await must(admin.auth.admin.deleteUser(user.id), 'cleanup stale auth user');
  }
  console.error(`[m32] stale harness users removed: ${staleUsers.length}`);

  const emailA = `m32-a-${runId}@coachflow.invalid`;
  const emailB = `m32-b-${runId}@coachflow.invalid`;
  const createdA = await must(admin.auth.admin.createUser({ email: emailA, password, email_confirm: true }), 'create user A');
  const createdB = await must(admin.auth.admin.createUser({ email: emailB, password, email_confirm: true }), 'create user B');
  const userA = createdA.user;
  const userB = createdB.user;
  userIds.push(userA.id, userB.id);
  console.error('[m32] current harness users created');

  const apiA = createClient(url, anonKey, options);
  const apiB = createClient(url, anonKey, options);
  await must(apiA.auth.signInWithPassword({ email: emailA, password }), 'login A');
  await must(apiB.auth.signInWithPassword({ email: emailB, password }), 'login B');

  const clientA = randomUUID();
  const clientB = randomUUID();
  const customB = randomUUID();
  fixtureIds.push(clientA, clientB, customB);
  await must(admin.from('clients').insert([
    { id: clientA, trainer_id: userA.id, first_name: 'M32 A' },
    { id: clientB, trainer_id: userB.id, first_name: 'M32 B' },
  ]), 'insert clients');
  await must(admin.from('exercise_library').insert({
    id: customB, trainer_id: userB.id, name: 'M32 B private', is_custom: true,
  }), 'insert B custom exercise');

  const systemOne = '22222222-2222-2222-2222-222222222201';
  const systemTwo = '22222222-2222-2222-2222-222222222202';
  const baseEntries = [
    { workout_exercise_id: null, exercise_id: systemOne, sets: 3, reps: 8, rpe: 7, rest_seconds: 90, weight: 40 },
    { workout_exercise_id: null, exercise_id: systemTwo, sets: 2, reps: 10, rpe: null, rest_seconds: 60, weight: 20 },
  ];
  const createdWorkout = await must(rpcSave(apiA, {
    p_workout_id: null, p_template_id: null, p_client_id: clientA,
    p_name: 'M32 create', p_scheduled_date: '2099-01-01',
    p_scheduled_time: '10:00:00', p_entries: baseEntries,
    p_expected_updated_at: null,
  }), 'save create');
  fixtureIds.push(createdWorkout);
  let state = await snapshot(createdWorkout);
  check(state.workouts.length === 1 && state.exercises.length === 2 && state.sets.length === 5,
    'save/create aggregate', { workout_id: createdWorkout, exercises: 2, sets: 5 });
  console.error('[m32] save flow qualification running');

  await mustFail(rpcSave(apiB, {
    p_workout_id: null, p_template_id: null, p_client_id: clientA,
    p_name: 'foreign', p_scheduled_date: null, p_scheduled_time: null,
    p_entries: [], p_expected_updated_at: null,
  }), 'save rejects foreign client');
  await mustFail(rpcSave(apiA, {
    p_workout_id: createdWorkout, p_template_id: null, p_client_id: clientA,
    p_name: 'foreign exercise', p_scheduled_date: '2099-01-01', p_scheduled_time: '10:00:00',
    p_entries: [{ ...baseEntries[0], exercise_id: customB }], p_expected_updated_at: state.workouts[0].updated_at,
  }), 'save rejects foreign exercise');

  const editEntries = [
    { ...baseEntries[1], workout_exercise_id: state.exercises[1].id, sets: 4 },
    { ...baseEntries[0], workout_exercise_id: state.exercises[0].id, sets: 1 },
  ];
  await must(rpcSave(apiA, {
    p_workout_id: createdWorkout, p_template_id: null, p_client_id: clientA,
    p_name: 'M32 edit', p_scheduled_date: '2099-01-01', p_scheduled_time: '10:00:00',
    p_entries: editEntries, p_expected_updated_at: state.workouts[0].updated_at,
  }), 'save edit');
  state = await snapshot(createdWorkout);
  check(state.workouts[0].name === 'M32 edit'
    && state.exercises[0].id === editEntries[0].workout_exercise_id
    && state.exercises[0].prescribed_sets === 4
    && state.exercises[1].prescribed_sets === 1
    && state.sets.length === 5,
  'save/edit reorder and set synchronization', { workout_id: createdWorkout });

  const beforeStale = JSON.stringify(state);
  await mustFail(rpcSave(apiA, {
    p_workout_id: createdWorkout, p_template_id: null, p_client_id: clientA,
    p_name: 'stale mutation', p_scheduled_date: '2099-01-01', p_scheduled_time: '10:00:00',
    p_entries: editEntries, p_expected_updated_at: '2000-01-01T00:00:00Z',
  }), 'stale save rejects before mutation');
  check(JSON.stringify(await snapshot(createdWorkout)) === beforeStale,
    'stale save leaves aggregate unchanged');

  const concurrencyState = await snapshot(createdWorkout);
  const concurrencyArgs = {
    p_workout_id: createdWorkout, p_template_id: null, p_client_id: clientA,
    p_scheduled_date: '2099-01-01', p_scheduled_time: '10:00:00',
    p_entries: editEntries, p_expected_updated_at: concurrencyState.workouts[0].updated_at,
  };
  const concurrentSaves = await Promise.all([
    rpcSave(apiA, { ...concurrencyArgs, p_name: 'concurrent one' }),
    rpcSave(apiA, { ...concurrencyArgs, p_name: 'concurrent two' }),
  ]);
  check(concurrentSaves.filter(result => !result.error).length === 1
    && concurrentSaves.filter(result => result.error).length === 1,
  'concurrent saves serialize with one stale rejection');

  const simple = randomUUID();
  fixtureIds.push(simple);
  await must(admin.from('workouts').insert({ id: simple, trainer_id: userA.id, client_id: clientA, name: 'simple', status: 'draft' }), 'insert simple');
  const simpleResult = await must(apiA.rpc('reschedule_workout_atomic', {
    p_workout_id: simple, p_scheduled_date: '2099-01-02', p_scheduled_time: '11:00:00', p_update_time: true, p_name: 'simple moved',
  }), 'simple reschedule');
  state = await snapshot(simpleResult);
  check(state.workouts[0].scheduled_date === '2099-01-02' && state.workouts[0].name === 'simple moved',
    'simple reschedule', { workout_id: simpleResult });

  const mergeSource = randomUUID();
  const mergeTarget = randomUUID();
  fixtureIds.push(mergeSource, mergeTarget);
  await must(admin.from('workouts').insert([
    { id: mergeSource, trainer_id: userA.id, client_id: clientA, name: 'merge source', status: 'draft' },
    { id: mergeTarget, trainer_id: userA.id, client_id: clientA, name: 'empty target', status: 'draft', scheduled_date: '2099-01-03', scheduled_time: '12:00:00' },
  ]), 'insert merge workouts');
  const mergeExercise = randomUUID();
  fixtureIds.push(mergeExercise);
  await must(admin.from('workout_exercises').insert({ id: mergeExercise, workout_id: mergeSource, exercise_id: systemOne, order_index: 0, prescribed_sets: 2 }), 'insert merge exercise');
  await must(admin.from('workout_exercise_sets').insert([
    { workout_exercise_id: mergeExercise, set_number: 1, reps: 8 },
    { workout_exercise_id: mergeExercise, set_number: 2, reps: 8 },
  ]), 'insert merge sets');
  const mergedId = await must(apiA.rpc('reschedule_workout_atomic', {
    p_workout_id: mergeSource, p_scheduled_date: '2099-01-03', p_scheduled_time: '12:00:00', p_update_time: true, p_name: 'merged',
  }), 'merge');
  state = await snapshot(mergedId);
  check(mergedId === mergeTarget && state.exercises.length === 1 && state.sets.length === 2
    && (await snapshot(mergeSource)).workouts.length === 0,
  'reschedule merge moves full graph and deletes source', { source_id: mergeSource, target_id: mergeTarget });

  const populatedOne = randomUUID();
  const populatedTwo = randomUUID();
  fixtureIds.push(populatedOne, populatedTwo);
  await must(admin.from('workouts').insert([
    { id: populatedOne, trainer_id: userA.id, client_id: clientA, name: 'pop one', status: 'draft' },
    { id: populatedTwo, trainer_id: userA.id, client_id: clientA, name: 'pop two', status: 'draft', scheduled_date: '2099-01-04', scheduled_time: '13:00:00' },
  ]), 'insert populated collision');
  await must(admin.from('workout_exercises').insert([
    { workout_id: populatedOne, exercise_id: systemOne, order_index: 0 },
    { workout_id: populatedTwo, exercise_id: systemTwo, order_index: 0 },
  ]), 'populate collision');
  const beforeOne = JSON.stringify(await snapshot(populatedOne));
  const beforeTwo = JSON.stringify(await snapshot(populatedTwo));
  await mustFail(apiA.rpc('reschedule_workout_atomic', {
    p_workout_id: populatedOne, p_scheduled_date: '2099-01-04', p_scheduled_time: '13:00:00', p_update_time: true, p_name: null,
  }), 'merge rejects two populated workouts');
  check(JSON.stringify(await snapshot(populatedOne)) === beforeOne
    && JSON.stringify(await snapshot(populatedTwo)) === beforeTwo,
  'populated merge rejection leaves both graphs unchanged');
  await mustFail(apiB.rpc('reschedule_workout_atomic', {
    p_workout_id: simple, p_scheduled_date: '2099-01-05', p_scheduled_time: '14:00:00', p_update_time: true, p_name: null,
  }), 'reschedule rejects foreign workout');
  console.error('[m32] reschedule flow qualification complete');

  const replaceWorkout = randomUUID();
  const replaceSource = randomUUID();
  const replaceFollowing = randomUUID();
  fixtureIds.push(replaceWorkout, replaceSource, replaceFollowing);
  await must(admin.from('workouts').insert({ id: replaceWorkout, trainer_id: userA.id, client_id: clientA, name: 'replace', status: 'draft' }), 'insert replace workout');
  await must(admin.from('workout_exercises').insert([
    { id: replaceSource, workout_id: replaceWorkout, exercise_id: systemOne, order_index: 0, prescribed_sets: 3 },
    { id: replaceFollowing, workout_id: replaceWorkout, exercise_id: systemTwo, order_index: 1, prescribed_sets: 1 },
  ]), 'insert replace exercises');
  await must(admin.from('workout_exercise_sets').insert([
    { workout_exercise_id: replaceSource, set_number: 1, reps: 8, completed: true },
    { workout_exercise_id: replaceSource, set_number: 2, reps: 8, completed: false },
    { workout_exercise_id: replaceSource, set_number: 3, reps: 8, completed: false },
  ]), 'insert replace sets');
  const replacementId = await must(apiA.rpc('replace_remaining_workout_sets_atomic', {
    p_workout_exercise_id: replaceSource, p_replacement_exercise_id: systemTwo,
    p_ordered_workout_exercise_ids: [replaceSource, replaceFollowing],
  }), 'replace remaining');
  state = await snapshot(replaceWorkout);
  check(state.exercises.map(row => row.id).join(',') === [replaceSource, replacementId, replaceFollowing].join(',')
    && state.sets.filter(row => row.workout_exercise_id === replaceSource).length === 1
    && state.sets.filter(row => row.workout_exercise_id === replacementId).length === 2,
  'replace preserves completed, moves remaining, and preserves following order',
  { workout_id: replaceWorkout, replacement_id: replacementId });
  await mustFail(apiA.rpc('replace_remaining_workout_sets_atomic', {
    p_workout_exercise_id: replaceSource, p_replacement_exercise_id: systemTwo,
    p_ordered_workout_exercise_ids: [replaceSource, replacementId, replaceFollowing],
  }), 'replace retry returns safe no-remaining domain error');
  await mustFail(apiB.rpc('replace_remaining_workout_sets_atomic', {
    p_workout_exercise_id: replaceFollowing, p_replacement_exercise_id: systemOne,
    p_ordered_workout_exercise_ids: [replaceSource, replacementId, replaceFollowing],
  }), 'replace rejects foreign workout');

  const concurrentReplaceWorkout = randomUUID();
  const concurrentReplaceSource = randomUUID();
  fixtureIds.push(concurrentReplaceWorkout, concurrentReplaceSource);
  await must(admin.from('workouts').insert({ id: concurrentReplaceWorkout, trainer_id: userA.id, client_id: clientA, name: 'concurrent replace', status: 'draft' }), 'insert concurrent replace workout');
  await must(admin.from('workout_exercises').insert({ id: concurrentReplaceSource, workout_id: concurrentReplaceWorkout, exercise_id: systemOne, order_index: 0, prescribed_sets: 2 }), 'insert concurrent source');
  await must(admin.from('workout_exercise_sets').insert([
    { workout_exercise_id: concurrentReplaceSource, set_number: 1, completed: false },
    { workout_exercise_id: concurrentReplaceSource, set_number: 2, completed: false },
  ]), 'insert concurrent sets');
  const concurrentReplaceBefore = await snapshot(concurrentReplaceWorkout);
  const replaceArgs = { p_workout_exercise_id: concurrentReplaceSource, p_replacement_exercise_id: systemTwo, p_ordered_workout_exercise_ids: [concurrentReplaceSource] };
  const replacements = await Promise.all([apiA.rpc('replace_remaining_workout_sets_atomic', replaceArgs), apiA.rpc('replace_remaining_workout_sets_atomic', replaceArgs)]);
  check(replacements.filter(result => !result.error).length === 1
    && replacements.filter(result => result.error).length === 1,
  'concurrent replace serializes with one safe rejection');

  const finalGraph = await snapshot(concurrentReplaceWorkout);
  check(finalGraph.sets.length === 2 && finalGraph.exercises.length === 2,
    'concurrent replace leaves no lost sets or duplicate replacement');
  await mustFail(rpcSave(apiA, {
    p_workout_id: concurrentReplaceWorkout, p_template_id: null, p_client_id: clientA,
    p_name: 'stale after replace', p_scheduled_date: null, p_scheduled_time: null,
    p_entries: [], p_expected_updated_at: concurrentReplaceBefore.workouts[0].updated_at,
  }), 'save rejects payload made stale by replace');
  console.error('[m32] replacement flow qualification complete');

  const reverseA = randomUUID();
  const reverseB = randomUUID();
  fixtureIds.push(reverseA, reverseB);
  await must(admin.from('workouts').insert([
    { id: reverseA, trainer_id: userA.id, client_id: clientA, name: 'reverse A', status: 'draft', scheduled_date: '2099-01-10', scheduled_time: '10:00:00' },
    { id: reverseB, trainer_id: userA.id, client_id: clientA, name: 'reverse B', status: 'draft', scheduled_date: '2099-01-11', scheduled_time: '11:00:00' },
  ]), 'insert reverse merge workouts');
  const reverseResults = await Promise.all([
    apiA.rpc('reschedule_workout_atomic', { p_workout_id: reverseA, p_scheduled_date: '2099-01-11', p_scheduled_time: '11:00:00', p_update_time: true, p_name: null }),
    apiA.rpc('reschedule_workout_atomic', { p_workout_id: reverseB, p_scheduled_date: '2099-01-10', p_scheduled_time: '10:00:00', p_update_time: true, p_name: null }),
  ]);
  const reverseRemaining = await must(admin.from('workouts').select('id').in('id', [reverseA, reverseB]), 'verify reverse merge');
  check(reverseResults.some(result => !result.error)
    && reverseRemaining.length === 1,
  'reversed concurrent merges terminate without deadlock and leave one parent',
  { success_count: reverseResults.filter(result => !result.error).length,
    error_count: reverseResults.filter(result => result.error).length });

  const saveMergeSource = randomUUID();
  const saveMergeTarget = randomUUID();
  const saveMergeExercise = randomUUID();
  fixtureIds.push(saveMergeSource, saveMergeTarget, saveMergeExercise);
  await must(admin.from('workouts').insert([
    { id: saveMergeSource, trainer_id: userA.id, client_id: clientA, name: 'save merge source', status: 'draft' },
    { id: saveMergeTarget, trainer_id: userA.id, client_id: clientA, name: 'save merge target', status: 'draft', scheduled_date: '2099-01-12', scheduled_time: '12:00:00' },
  ]), 'insert save-vs-merge workouts');
  await must(admin.from('workout_exercises').insert({ id: saveMergeExercise, workout_id: saveMergeSource, exercise_id: systemOne, order_index: 0, prescribed_sets: 1, prescribed_reps: 8, rest_seconds: 90 }), 'insert save-vs-merge exercise');
  await must(admin.from('workout_exercise_sets').insert({ workout_exercise_id: saveMergeExercise, set_number: 1, reps: 8 }), 'insert save-vs-merge set');
  const saveMergeBefore = await snapshot(saveMergeSource);
  const [saveRace, mergeRace] = await Promise.all([
    rpcSave(apiA, {
      p_workout_id: saveMergeSource, p_template_id: null, p_client_id: clientA,
      p_name: 'save raced', p_scheduled_date: null, p_scheduled_time: null,
      p_entries: [{ workout_exercise_id: saveMergeExercise, exercise_id: systemOne, sets: 1, reps: 8, rpe: null, rest_seconds: 90, weight: 0 }],
      p_expected_updated_at: saveMergeBefore.workouts[0].updated_at,
    }),
    apiA.rpc('reschedule_workout_atomic', {
      p_workout_id: saveMergeSource, p_scheduled_date: '2099-01-12', p_scheduled_time: '12:00:00', p_update_time: true, p_name: 'merge raced',
    }),
  ]);
  const saveMergeFinal = await snapshot(saveMergeTarget);
  check(!mergeRace.error && saveMergeFinal.workouts.length === 1
    && saveMergeFinal.exercises.length === 1 && saveMergeFinal.sets.length === 1,
  'save versus merge serializes without lost graph',
  { save_result: saveRace.error ? 'safe_error' : 'committed', merge_result: 'committed' });
  console.error('[m32] concurrency qualification complete');

  report = {
    target_ref: projectRef,
    production_touched: false,
    user_ids: userIds,
    fixture_ids: fixtureIds,
    scenario_count: results.length,
    all_passed: results.every(result => result.passed),
    results,
  };
} finally {
  console.error('[m32] cleanup started');
  if (userIds.length) {
    await must(admin.from('clients').delete().in('trainer_id', userIds), 'cleanup clients');
    await must(admin.from('exercise_library').delete().in('trainer_id', userIds), 'cleanup exercises');
    for (const id of userIds) await must(admin.auth.admin.deleteUser(id), 'cleanup auth user');
  }
  const clientCheck = userIds.length
    ? await admin.from('clients').select('id', { count: 'exact', head: true }).in('trainer_id', userIds)
    : { count: 0, error: null };
  const exerciseCheck = userIds.length
    ? await admin.from('exercise_library').select('id', { count: 'exact', head: true }).in('trainer_id', userIds)
    : { count: 0, error: null };
  if (clientCheck.error || exerciseCheck.error) throw new Error('Hosted cleanup verification failed');
  const clientResidue = clientCheck.count ?? -1;
  const exerciseResidue = exerciseCheck.count ?? -1;
  cleanup = {
    passed: clientResidue === 0 && exerciseResidue === 0,
    client_residue: clientResidue,
    custom_exercise_residue: exerciseResidue,
    deleted_auth_user_count: userIds.length,
  };
  console.error(`[m32] cleanup complete: clients=${clientResidue}, exercises=${exerciseResidue}`);
}

if (report) {
  report.cleanup = cleanup;
  report.all_passed = report.all_passed && cleanup.passed;
  console.log(JSON.stringify(report, null, 2));
}
