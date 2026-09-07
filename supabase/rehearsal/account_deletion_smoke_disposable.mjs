import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const projectRef = 'wawvjwniavdmnzyozlbj';
const forbiddenProductionRef = 'hcmkxgdavtxeeekvucis';
const url = `https://${projectRef}.supabase.co`;

let input = '';
for await (const chunk of process.stdin) input += chunk;
const keys = JSON.parse(input);
const anonKey = keys.find((key) => key.name === 'anon')?.api_key;
const serviceKey = keys.find((key) => key.name === 'service_role')?.api_key;

if (!anonKey || !serviceKey || projectRef === forbiddenProductionRef || url.includes(forbiddenProductionRef)) {
  throw new Error('Disposable identity/API-key gate failed');
}

const options = {
  auth: { autoRefreshToken: false, persistSession: false },
  global: {
    fetch: (request, init = {}) => fetch(request, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(45_000),
    }),
  },
};
const admin = createClient(url, serviceKey, options);
const userClient = createClient(url, anonKey, options);
const runId = Date.now().toString(36);
const email = `account-delete-smoke-${runId}@coachflow.invalid`;
const password = `Delete-${randomUUID()}!aA9`;
const ids = {
  user: null,
  client: randomUUID(),
  exercise: randomUUID(),
  template: randomUUID(),
  templateExercise: randomUUID(),
  workout: randomUUID(),
  workoutExercise: randomUUID(),
  set: randomUUID(),
  measurement: randomUUID(),
};
let stage = 'identity_gate';

const must = async (promise, label) => {
  const result = await promise;
  if (result.error) {
    throw new Error(`${label}: ${result.error.code ?? result.error.status ?? ''} ${result.error.message}`.trim());
  }
  return result.data;
};

const count = async (table, column, value) => {
  const { count: valueCount, error } = await admin
    .from(table)
    .select('*', { count: 'exact', head: true })
    .eq(column, value);
  if (error) throw new Error(`count ${table}: ${error.code ?? ''} ${error.message}`.trim());
  return valueCount ?? 0;
};

const snapshot = async () => {
  if (!ids.user) return null;
  const authResult = await admin.auth.admin.getUserById(ids.user);
  const counts = {
    auth_users: authResult.data?.user ? 1 : 0,
    trainer_profiles: await count('trainer_profiles', 'id', ids.user),
    clients: await count('clients', 'id', ids.client),
    exercise_library: await count('exercise_library', 'id', ids.exercise),
    workout_templates: await count('workout_templates', 'id', ids.template),
    workout_template_exercises: await count('workout_template_exercises', 'id', ids.templateExercise),
    workouts: await count('workouts', 'id', ids.workout),
    workout_exercises: await count('workout_exercises', 'id', ids.workoutExercise),
    workout_exercise_sets: await count('workout_exercise_sets', 'id', ids.set),
    client_measurements: await count('client_measurements', 'id', ids.measurement),
  };
  return {
    counts,
    residue_count: Object.values(counts).reduce((sum, value) => sum + value, 0),
    auth_lookup_status: authResult.error?.status ?? null,
  };
};

try {
  stage = 'create_one_auth_user';
  const created = await must(
    admin.auth.admin.createUser({ email, password, email_confirm: true }),
    'create disposable test user',
  );
  ids.user = created.user.id;

  stage = 'authenticate_product_client';
  await must(userClient.auth.signInWithPassword({ email, password }), 'sign in test user');

  stage = 'create_minimal_linked_graph';
  await must(admin.from('trainer_profiles').upsert({
    id: ids.user,
    email,
    first_name: 'Deletion',
    last_name: 'Smoke',
    full_name: 'Deletion Smoke',
  }), 'create trainer profile');
  await must(admin.from('clients').insert({
    id: ids.client,
    trainer_id: ids.user,
    first_name: 'Deletion client',
  }), 'create client');
  await must(admin.from('exercise_library').insert({
    id: ids.exercise,
    trainer_id: ids.user,
    name: 'Deletion custom exercise',
    is_custom: true,
  }), 'create exercise');
  await must(admin.from('workout_templates').insert({
    id: ids.template,
    trainer_id: ids.user,
    client_id: ids.client,
    name: 'Deletion client template',
    category: 'client',
    is_global: false,
  }), 'create client template');
  await must(admin.from('workout_template_exercises').insert({
    id: ids.templateExercise,
    template_id: ids.template,
    exercise_id: ids.exercise,
    order_index: 0,
  }), 'create template exercise');
  await must(admin.from('workouts').insert({
    id: ids.workout,
    client_id: ids.client,
    trainer_id: ids.user,
    template_id: ids.template,
    name: 'Deletion workout',
    status: 'completed',
  }), 'create workout');
  await must(admin.from('workout_exercises').insert({
    id: ids.workoutExercise,
    workout_id: ids.workout,
    exercise_id: ids.exercise,
    order_index: 0,
  }), 'create workout exercise');
  await must(admin.from('workout_exercise_sets').insert({
    id: ids.set,
    workout_exercise_id: ids.workoutExercise,
    set_number: 1,
    weight: 20,
    reps: 8,
    completed: true,
  }), 'create workout set');
  await must(admin.from('client_measurements').insert({
    id: ids.measurement,
    client_id: ids.client,
    measured_at: '2099-01-01',
    weight: 80,
    notes: 'account deletion smoke',
  }), 'create client measurement');

  const before = await snapshot();
  if (!before || Object.values(before.counts).some((value) => value !== 1)) {
    throw new Error(`fixture graph incomplete: ${JSON.stringify(before)}`);
  }

  stage = 'invoke_product_delete_trainer_account_rpc';
  await must(userClient.rpc('delete_trainer_account'), 'product account deletion RPC');

  stage = 'verify_post_delete';
  const after = await snapshot();
  const passed = after?.residue_count === 0;
  console.log(JSON.stringify({
    target_ref: projectRef,
    production_touched: false,
    implementation: "authenticated supabase.rpc('delete_trainer_account')",
    test_users_created: 1,
    graph_before: before.counts,
    product_deletion_invoked: true,
    graph_after: after?.counts,
    auth_user_deleted: after?.counts.auth_users === 0,
    app_graph_deleted: after && Object.entries(after.counts)
      .filter(([name]) => name !== 'auth_users')
      .every(([, value]) => value === 0),
    orphan_rows: after?.residue_count ?? null,
    residue_count: after?.residue_count ?? null,
    defect_found: !passed,
    passed,
  }, null, 2));
  if (!passed) process.exitCode = 2;
} catch (error) {
  let afterFailure = null;
  try {
    afterFailure = await snapshot();
  } catch (snapshotError) {
    afterFailure = { snapshot_error: snapshotError.message };
  }
  console.log(JSON.stringify({
    target_ref: projectRef,
    production_touched: false,
    failed_stage: stage,
    error: error.message,
    automatic_remediation_performed: false,
    state_after_failure: afterFailure,
    passed: false,
  }, null, 2));
  process.exitCode = 1;
}
