import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadMigrations } from './lib/migrations.mjs';

const migrations = loadMigrations();
const migrationSql = migrations.map(migration => migration.sql).join('\n');
const finalPolicies = new Map();

const splitTopLevelSqlStatements = sql => {
  const statements = [];
  let current = '';
  let index = 0;
  let state = 'normal';
  let dollarTag = '';

  while (index < sql.length) {
    const char = sql[index];
    const next = sql[index + 1];

    if (state === 'normal') {
      if (char === '-' && next === '-') {
        state = 'line-comment'; current += '  '; index += 2; continue;
      }
      if (char === '/' && next === '*') {
        state = 'block-comment'; current += '  '; index += 2; continue;
      }
      if (char === "'") {
        state = 'single-quote'; current += char; index += 1; continue;
      }
      if (char === '"') {
        state = 'double-quote'; current += char; index += 1; continue;
      }
      if (char === '$') {
        const match = /^\$[a-zA-Z_][a-zA-Z0-9_]*\$|^\$\$/.exec(sql.slice(index));
        if (match) {
          dollarTag = match[0]; state = 'dollar-quote'; current += dollarTag; index += dollarTag.length; continue;
        }
      }
      current += char;
      index += 1;
      if (char === ';') {
        if (current.trim()) statements.push(current.trim());
        current = '';
      }
      continue;
    }

    if (state === 'line-comment') {
      if (char === '\n') { state = 'normal'; current += '\n'; } else current += ' ';
      index += 1; continue;
    }
    if (state === 'block-comment') {
      if (char === '*' && next === '/') { state = 'normal'; current += '  '; index += 2; }
      else { current += char === '\n' ? '\n' : ' '; index += 1; }
      continue;
    }
    if (state === 'single-quote') {
      current += char;
      if (char === "'" && next === "'") { current += next; index += 2; }
      else if (char === "'") { state = 'normal'; index += 1; }
      else index += 1;
      continue;
    }
    if (state === 'double-quote') {
      current += char;
      if (char === '"' && next === '"') { current += next; index += 2; }
      else if (char === '"') { state = 'normal'; index += 1; }
      else index += 1;
      continue;
    }
    if (state === 'dollar-quote') {
      if (sql.startsWith(dollarTag, index)) {
        current += dollarTag; state = 'normal'; index += dollarTag.length;
      } else {
        current += char; index += 1;
      }
    }
  }

  if (current.trim()) statements.push(current.trim());
  return statements;
};

const maskSqlCommentsAndLiterals = sql => {
  let masked = '';
  let index = 0;
  let state = 'normal';
  let dollarTag = '';

  while (index < sql.length) {
    const char = sql[index];
    const next = sql[index + 1];

    if (state === 'normal') {
      if (char === '-' && next === '-') {
        state = 'line-comment'; masked += '  '; index += 2; continue;
      }
      if (char === '/' && next === '*') {
        state = 'block-comment'; masked += '  '; index += 2; continue;
      }
      if (char === "'") {
        state = 'single-quote'; masked += ' '; index += 1; continue;
      }
      if (char === '"') {
        state = 'double-quote'; masked += ' '; index += 1; continue;
      }
      if (char === '$') {
        const match = /^\$[a-zA-Z_][a-zA-Z0-9_]*\$|^\$\$/.exec(sql.slice(index));
        if (match) {
          dollarTag = match[0]; state = 'dollar-quote'; masked += ' '.repeat(dollarTag.length); index += dollarTag.length; continue;
        }
      }
      masked += char;
      index += 1;
      continue;
    }

    if (state === 'line-comment') {
      if (char === '\n') { state = 'normal'; masked += '\n'; } else masked += ' ';
      index += 1; continue;
    }
    if (state === 'block-comment') {
      if (char === '*' && next === '/') { state = 'normal'; masked += '  '; index += 2; }
      else { masked += char === '\n' ? '\n' : ' '; index += 1; }
      continue;
    }
    if (state === 'single-quote') {
      if (char === "'" && next === "'") { masked += '  '; index += 2; }
      else if (char === "'") { state = 'normal'; masked += ' '; index += 1; }
      else { masked += char === '\n' ? '\n' : ' '; index += 1; }
      continue;
    }
    if (state === 'double-quote') {
      if (char === '"' && next === '"') { masked += '  '; index += 2; }
      else if (char === '"') { state = 'normal'; masked += ' '; index += 1; }
      else { masked += char === '\n' ? '\n' : ' '; index += 1; }
      continue;
    }
    if (state === 'dollar-quote') {
      if (sql.startsWith(dollarTag, index)) {
        masked += ' '.repeat(dollarTag.length); state = 'normal'; index += dollarTag.length;
      } else {
        masked += char === '\n' ? '\n' : ' '; index += 1;
      }
    }
  }

  assert.equal(state, 'normal', 'SQL audit file contains an unterminated comment or literal');
  return masked;
};

const protectedTables = ['exercise_library', 'workout_templates', 'workout_template_exercises'];
const sqlStatements = splitTopLevelSqlStatements(migrationSql);

for (const statement of sqlStatements) {
  const dropMatch = /^DROP\s+POLICY\s+(IF\s+EXISTS\s+)?(?:"([^"]+)"|([a-z_][a-z0-9_$]*))\s+ON\s+(?:public\.)?([a-z_][a-z0-9_]*)\s*;$/i.exec(statement);
  if (dropMatch) {
    const [, ifExists, quotedName, unquotedName, table] = dropMatch;
    if (protectedTables.includes(table)) {
      assert(ifExists, `protected policy drops must use IF EXISTS: ${statement}`);
      assert(quotedName, `protected policy names must use the reviewed quoted form: ${statement}`);
    }
    finalPolicies.delete(`${table}.${quotedName ?? unquotedName}`);
    continue;
  }

  const createMatch = /^CREATE\s+POLICY\s+(?:"([^"]+)"|([a-z_][a-z0-9_$]*))\s+ON\s+(?:public\.)?([a-z_][a-z0-9_]*)\s+([\s\S]*);$/i.exec(statement);
  if (createMatch) {
    const [, quotedName, unquotedName, table] = createMatch;
    if (protectedTables.includes(table)) {
      assert(quotedName, `protected policy names must use the reviewed quoted form: ${statement}`);
    }
    finalPolicies.set(`${table}.${quotedName ?? unquotedName}`, statement);
    continue;
  }

  if (/^(?:CREATE|DROP|ALTER)\s+POLICY\b/i.test(statement)) {
    assert.fail(`Unrecognized top-level policy statement: ${statement}`);
  }

  if (/^(?:DO|CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION)\b/i.test(statement)) {
    assert.doesNotMatch(
      statement,
      /\b(?:CREATE|DROP|ALTER)\s+POLICY\b[\s\S]*?\bON\s+(?:public\.)?(?:exercise_library|workout_templates|workout_template_exercises)\b/i,
      'dynamic policy DDL is not allowed on protected tables',
    );
    assert.doesNotMatch(
      statement,
      /\bALTER\s+TABLE\s+(?:public\.)?(?:exercise_library|workout_templates|workout_template_exercises)\s+DISABLE\s+ROW\s+LEVEL\s+SECURITY\b/i,
      'dynamic RLS disabling is not allowed on protected tables',
    );
  }
}

const normalize = sql => sql.toLowerCase().replace(/\s+/g, ' ').trim();
const compact = sql => sql.toLowerCase().replace(/\s+/g, '');
const extractClause = (statement, clauseName) => {
  const clausePattern = clauseName === 'WITH CHECK' ? /\bWITH\s+CHECK\s*\(/i : /\bUSING\s*\(/i;
  const match = clausePattern.exec(statement);
  if (!match) return null;

  const openingParenthesis = statement.indexOf('(', match.index);
  let depth = 0;
  let quote = null;
  for (let index = openingParenthesis; index < statement.length; index += 1) {
    const char = statement[index];
    const next = statement[index + 1];
    if (quote) {
      if (char === quote && next === quote) { index += 1; continue; }
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"') { quote = char; continue; }
    if (char === '(') depth += 1;
    if (char === ')') {
      depth -= 1;
      if (depth === 0) return statement.slice(openingParenthesis + 1, index);
    }
  }
  assert.fail(`Unbalanced ${clauseName} clause in policy: ${statement}`);
};
const policiesFor = table => [...finalPolicies.entries()]
  .filter(([key]) => key.startsWith(`${table}.`))
  .map(([key, statement]) => ({ name: key.slice(table.length + 1), statement }));

const assertPolicyNames = (table, expectedNames) => {
  assert.deepEqual(
    policiesFor(table).map(policy => policy.name).sort(),
    [...expectedNames].sort(),
    `${table} must have only the reviewed final policies`,
  );
};

const getPolicy = (table, name) => {
  const statement = finalPolicies.get(`${table}.${name}`);
  assert(statement, `Missing final policy: ${table}.${name}`);
  return normalize(statement);
};

const exercisePolicyNames = [
  'Authenticated users read own custom and system exercises',
  'Trainers create own custom exercises',
  'Trainers update own custom exercises',
  'Trainers delete own custom exercises',
];
const templatePolicyNames = [
  'Authenticated users read own and system templates',
  'Trainers create own private templates',
  'Trainers update own private templates',
  'Trainers delete own private templates',
];
const templateExercisePolicyNames = [
  'Template exercises follow canonical template visibility',
  'Trainers create exercises in own private templates',
  'Trainers update exercises in own private templates',
  'Trainers delete exercises from own private templates',
];

assertPolicyNames('exercise_library', exercisePolicyNames);
assertPolicyNames('workout_templates', [...templatePolicyNames, 'Entitlement templates']);
assertPolicyNames('workout_template_exercises', [...templateExercisePolicyNames, 'Entitlement template exercises']);
for (const [table,name,predicate] of [
 ['workout_templates','Entitlement templates','client_idisnullorcoachflow_private.can_client(client_id)'],
 ['workout_template_exercises','Entitlement template exercises','coachflow_private.can_template(template_id)'],
]) {
 const statement=getPolicy(table,name);
 assert.match(statement,/as restrictive for all to authenticated/);
 assert.equal(compact(extractClause(statement,'USING')),predicate);
 assert.equal(compact(extractClause(statement,'WITH CHECK')),predicate);
}

const exerciseRead = getPolicy('exercise_library', exercisePolicyNames[0]);
assert.match(exerciseRead, /for select to authenticated/);
assert.equal(
  compact(extractClause(exerciseRead, 'USING')),
  `(trainer_id=(selectauth.uid())andis_custom=true)or(trainer_idisnullandis_custom=false)`,
);

const exerciseInsert = getPolicy('exercise_library', exercisePolicyNames[1]);
assert.match(exerciseInsert, /for insert to authenticated/);
assert.equal(compact(extractClause(exerciseInsert, 'WITH CHECK')), `trainer_id=(selectauth.uid())andis_custom=true`);

const exerciseUpdate = getPolicy('exercise_library', exercisePolicyNames[2]);
assert.match(exerciseUpdate, /for update to authenticated/);
assert.equal(compact(extractClause(exerciseUpdate, 'USING')), `trainer_id=(selectauth.uid())andis_custom=true`);
assert.equal(compact(extractClause(exerciseUpdate, 'WITH CHECK')), `trainer_id=(selectauth.uid())andis_custom=true`);

const exerciseDelete = getPolicy('exercise_library', exercisePolicyNames[3]);
assert.match(exerciseDelete, /for delete to authenticated/);
assert.equal(compact(extractClause(exerciseDelete, 'USING')), `trainer_id=(selectauth.uid())andis_custom=true`);

const templateRead = getPolicy('workout_templates', templatePolicyNames[0]);
assert.match(templateRead, /for select to authenticated/);
assert.equal(
  compact(extractClause(templateRead, 'USING')),
  `(trainer_id=(selectauth.uid())andis_global=falseandlower(btrim(category))<>'global')or(trainer_idisnullandis_global=true)`,
);

const privateTemplatePredicate = `trainer_id=(selectauth.uid())andis_global=falseandlower(btrim(category))<>'global'`;
const privateTemplateCheck = `${privateTemplatePredicate}and(client_idisnullorexists(select1frompublic.clientswhereclients.id=workout_templates.client_idandclients.trainer_id=(selectauth.uid())))`;
const assertPrivateTemplateWrite = (name, command, expectedUsing, expectedCheck) => {
  const statement = getPolicy('workout_templates', name);
  assert.match(statement, new RegExp(`for ${command} to authenticated`));
  assert.equal(extractClause(statement, 'USING') === null ? null : compact(extractClause(statement, 'USING')), expectedUsing);
  assert.equal(extractClause(statement, 'WITH CHECK') === null ? null : compact(extractClause(statement, 'WITH CHECK')), expectedCheck);
};

assertPrivateTemplateWrite(templatePolicyNames[1], 'insert', null, privateTemplateCheck);
assertPrivateTemplateWrite(templatePolicyNames[2], 'update', privateTemplatePredicate, privateTemplateCheck);
assertPrivateTemplateWrite(templatePolicyNames[3], 'delete', privateTemplatePredicate, null);

const childRead = getPolicy('workout_template_exercises', templateExercisePolicyNames[0]);
const childPrivatePredicate = `exists(select1frompublic.workout_templateswhereworkout_templates.id=workout_template_exercises.template_idandworkout_templates.trainer_id=(selectauth.uid())andworkout_templates.is_global=falseandlower(btrim(workout_templates.category))<>'global')`;
const childExercisePredicate = `exists(select1frompublic.exercise_libraryasreferenced_exercisewherereferenced_exercise.id=workout_template_exercises.exercise_idand((referenced_exercise.trainer_id=(selectauth.uid())andreferenced_exercise.is_custom=true)or(referenced_exercise.trainer_idisnullandreferenced_exercise.is_custom=false)))`;
const childPrivateWriteCheck = `${childPrivatePredicate}and${childExercisePredicate}`;
assert.equal(
  compact(extractClause(childRead, 'USING')),
  `exists(select1frompublic.workout_templateswhereworkout_templates.id=workout_template_exercises.template_idand((workout_templates.trainer_id=(selectauth.uid())andworkout_templates.is_global=falseandlower(btrim(workout_templates.category))<>'global')or(workout_templates.trainer_idisnullandworkout_templates.is_global=true)))`,
);

const childInsert = getPolicy('workout_template_exercises', templateExercisePolicyNames[1]);
assert.equal(compact(extractClause(childInsert, 'WITH CHECK')), childPrivateWriteCheck);
const childUpdate = getPolicy('workout_template_exercises', templateExercisePolicyNames[2]);
assert.equal(compact(extractClause(childUpdate, 'USING')), childPrivatePredicate);
assert.equal(compact(extractClause(childUpdate, 'WITH CHECK')), childPrivateWriteCheck);
const childDelete = getPolicy('workout_template_exercises', templateExercisePolicyNames[3]);
assert.equal(compact(extractClause(childDelete, 'USING')), childPrivatePredicate);

const rlsTables = [
  'trainer_profiles',
  'clients',
  'exercise_library',
  'workout_templates',
  'workout_template_exercises',
  'workouts',
  'workout_exercises',
  'workout_exercise_sets',
  'client_measurements',
  'trainer_hidden_exercises',
  'user_roles',
  'feedback',
];

rlsTables.forEach(table => {
  const enabled = new RegExp(`alter\\s+table\\s+(?:public\\.)?${table}\\s+enable\\s+row\\s+level\\s+security`, 'i');
  assert.match(migrationSql, enabled, `${table} must have RLS enabled in migration history`);
});

protectedTables.forEach(table => {
  const stateChanges = sqlStatements
    .map(statement => new RegExp(
      `^alter\\s+table\\s+(?:public\\.)?${table}\\s+(enable|disable)\\s+row\\s+level\\s+security\\s*;$`,
      'i',
    ).exec(statement))
    .filter(Boolean);
  assert(stateChanges.length > 0, `${table} must explicitly set final RLS state`);
  assert.equal(stateChanges.at(-1)[1].toLowerCase(), 'enable', `${table} final RLS state must be ENABLE`);
});

for (const [key, statement] of finalPolicies) {
  const roleClause = /\bTO\s+([\s\S]*?)(?=\bUSING\b|\bWITH\s+CHECK\b|;)/i.exec(statement);
  assert(roleClause, `${key} must declare its policy role explicitly`);
  assert.equal(normalize(roleClause[1]), 'authenticated', `${key} must be restricted to authenticated only`);
}

const hardeningMigrationPath = resolve(
  'supabase/migrations/20260813120000_harden_global_content_rls.sql',
);
const hardeningMigration = readFileSync(hardeningMigrationPath, 'utf8');
const hardeningStatements = splitTopLevelSqlStatements(hardeningMigration);
const lockIndex = hardeningStatements.findIndex(statement => /^LOCK\s+TABLE\b/i.test(statement));
const preflightIndex = hardeningStatements.findIndex(statement => /^DO\b/i.test(statement));
const firstPolicyMutationIndex = hardeningStatements.findIndex(statement => /^DROP\s+POLICY\b/i.test(statement));
assert(lockIndex >= 0, 'hardening migration must lock protected tables before preflight');
assert(preflightIndex >= 0, 'hardening migration must contain a top-level preflight DO block');
assert(firstPolicyMutationIndex >= 0, 'hardening migration must replace the vulnerable policies');
assert(lockIndex < preflightIndex, 'protected tables must be locked before the data/policy preflight');
assert(
  preflightIndex < firstPolicyMutationIndex,
  'data/policy preflight must run before any RLS policy is changed',
);
assert.match(hardeningMigration, /RAISE EXCEPTION[\s\S]*inconsistent rows exist/);
assert.match(hardeningMigration, /RAISE EXCEPTION[\s\S]*unexpected permissive policies exist/);
assert.match(hardeningMigration, /invalid_template_exercise_reference_count/);
assert.match(hardeningMigration, /exercise\.trainer_id\s*=\s*template\.trainer_id/);

const preflightPath = resolve(
  'supabase/preflight/20260813120000_harden_global_content_rls.sql',
);
const preflightWithoutComments = readFileSync(preflightPath, 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*--.*$/gm, '');
assert.doesNotMatch(
  preflightWithoutComments,
  /^\s*(?:update|delete|insert|alter|create|drop|truncate|grant|revoke)\b/im,
  'remote preflight must remain read-only',
);
assert.doesNotMatch(
  preflightWithoutComments,
  /\b(?:insert|update|delete|alter|create|drop|truncate|grant|revoke|call|do|copy|merge)\b/i,
  'remote preflight must not contain mutating SQL anywhere outside comments',
);
assert.doesNotMatch(preflightWithoutComments, /^\s*WITH\b/im, 'remote preflight must use simple SELECT statements only');
const preflightStatements = preflightWithoutComments.split(';').map(statement => statement.trim()).filter(Boolean);
preflightStatements.forEach(statement => assert.match(statement, /^SELECT\b/i, 'remote preflight allows only SELECT'));
assert.match(preflightWithoutComments, /UNKNOWN system ID — investigate/);
assert.match(preflightWithoutComments, /known seed ID — verify content/);
assert.match(preflightWithoutComments, /template_exercise\.id AS template_exercise_id/);
assert.match(preflightWithoutComments, /exercise\.trainer_id = template\.trainer_id/);

const integrationTestPath = resolve(
  'supabase/tests/database/rls_global_content.test.sql',
);
const integrationTest = readFileSync(integrationTestPath, 'utf8');
const integrationStatements = splitTopLevelSqlStatements(integrationTest);
const integrationAssertions = integrationStatements.filter(statement => (
  /^SELECT\s+(?:lives_ok|throws_ok|results_eq|is)\s*\(/i.test(statement)
));
const integrationPlanStatement = integrationStatements.find(statement => /^SELECT\s+plan\(\d+\);$/i.test(statement));
assert(integrationPlanStatement, 'pgTAP suite must declare an integer plan');
const integrationPlan = Number(/plan\((\d+)\)/i.exec(integrationPlanStatement)[1]);
assert.equal(
  integrationAssertions.length,
  integrationPlan,
  'pgTAP plan and executable assertion count must stay aligned',
);
const integrationAssertionSql = integrationAssertions.join('\n');
[
  'User A can create an owned custom exercise',
  'User A cannot create a global system exercise',
  'User B cannot edit User A custom exercise',
  'User A cannot create is_custom=false',
  'User A cannot convert a custom exercise into a system exercise',
  'A regular user cannot edit a system exercise',
  'User A can delete an owned custom exercise',
  'User A cannot delete a system exercise',
  'User A can create an owned private template',
  'User B cannot edit User A private template',
  'User A cannot create is_global=true',
  'User A cannot create category=global',
  'A seeded system template remains readable',
  'User A can delete an owned private template',
  'User A cannot delete a global system template',
  'User B cannot add a child to User A private template',
  'User A cannot add a child to a global system template',
  'User A cannot retarget a private child to User B inaccessible custom exercise',
  'User A cannot attach User B inaccessible custom exercise',
  'User A can retarget a private child to an owned custom exercise',
  'User A can retarget a private child to a canonical system exercise',
  'User A can delete a child of an owned private template',
  'Anonymous cannot insert an exercise',
  'Anonymous cannot insert a template',
  'Anonymous cannot insert a template child',
  'Anonymous cannot update template children',
  'Anonymous cannot delete template children',
  'Admin can update and archive feedback',
  'Admin role does not bypass system exercise protection',
  'Admin can still use the normal owned private template workflow',
].forEach(scenario => assert(
  integrationAssertionSql.includes(scenario),
  `local RLS integration matrix is missing: ${scenario}`,
));
assert.match(integrationTest, /BEGIN;[\s\S]*ROLLBACK;/);
assert.equal(integrationPlan, 75, 'Phase 1B-1 pgTAP plan must contain all 75 candidate assertions');

[
  'supabase/preflight/remote_database_attestation.sql',
  'supabase/preflight/remote_database_attestation_phase2.sql',
  'supabase/preflight/migration_ledger_recovery_snapshot.sql',
].forEach(auditPath => {
  const auditSql = readFileSync(resolve(auditPath), 'utf8');
  const auditStatements = splitTopLevelSqlStatements(auditSql);
  assert.equal(auditStatements.length, 1, `${auditPath} must contain exactly one top-level SQL statement`);
  assert.match(auditStatements[0], /^SELECT\b/i, `${auditPath} must be one SELECT statement`);

  const executableSql = maskSqlCommentsAndLiterals(auditSql);
  assert.doesNotMatch(
    executableSql,
    /\b(?:insert|update|delete|alter|create|drop|truncate|grant|revoke|call|do|copy|merge|lock|set|reset|vacuum|analyze|refresh|comment)\b/i,
    `${auditPath} must remain strictly read-only`,
  );
});

console.log('Database RLS convention checks passed: canonical system/private policies and preflight guards are present.');
console.log('Runtime A/B policy behavior still requires npm.cmd run check:db-rebuild with local Supabase.');
