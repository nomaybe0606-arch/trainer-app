import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceRelative =
  'supabase/tests/database/rls_similar_exercise_integrity.test.sql';
const outputRelative =
  'supabase/tests/database/rls_similar_exercise_integrity.evidence.test.sql';
const expectedSourceHash =
  '48a199afb720f173ecabcdfd09b684fd5749d5d18cb9a49a75ba4222a0b9c615';
const candidateHash =
  'ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e';
const checkOnly = process.argv.includes('--check');
const normalize = value => value.replace(/\r\n?/g, '\n');
const sha256 = value => createHash('sha256').update(value, 'utf8').digest('hex');

const source = normalize(readFileSync(resolve(root, sourceRelative), 'utf8'));
assert.equal(sha256(source), expectedSourceHash,
  'Frozen 44-assertion source suite changed; refusing evidence generation');
assert.equal((source.match(/SELECT plan\(44\);/g) ?? []).length, 1,
  'Expected exactly one plan(44) call');
assert.equal((source.match(/^SELECT \* FROM finish\(\);/gm) ?? []).length, 1,
  'Expected exactly one finish() call');

const assertionPattern =
  /^SELECT (?=(?:is|ok|matches|lives_ok|throws_ok|results_eq)\()/gm;
assert.equal((source.match(assertionPattern) ?? []).length, 44,
  'Frozen source must contain exactly 44 assertion calls');
const throwsCalls = source.match(/SELECT throws_ok\([\s\S]*?\n\);/g) ?? [];
assert.equal(throwsCalls.length, 13,
  'Expected thirteen throws_ok assertions');
for (const call of throwsCalls) {
  assert.match(call,
    /\$\$,\s*'(?:23514|42501)',\s*(?:NULL|'[^']*'),\s*'[^']*'\s*\);$/,
    'Every throws_ok assertion must use the explicit SQLSTATE/message overload');
}

const tableSetup = `SET LOCAL search_path = public, extensions;\n\n` +
  `CREATE TEMP TABLE phase1c_migration_31_tap_output (\n` +
  `  tap_line text NOT NULL\n` +
  `) ON COMMIT DROP;\n\n` +
  `GRANT INSERT ON TABLE pg_temp.phase1c_migration_31_tap_output\n` +
  `  TO authenticated, anon;`;

const capturePrefix =
  'INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)\n';

const aggregation = `WITH expanded_output AS (\n` +
  `  SELECT\n` +
  `    split.line_order,\n` +
  `    btrim(split.line) AS line\n` +
  `  FROM pg_temp.phase1c_migration_31_tap_output AS captured\n` +
  `  CROSS JOIN LATERAL pg_catalog.regexp_split_to_table(\n` +
  `    captured.tap_line, E'\\\\r?\\\\n'\n` +
  `  ) WITH ORDINALITY AS split(line, line_order)\n` +
  `), plan_state AS (\n` +
  `  SELECT max(substring(line FROM '^1\\.\\.(\\d+)$')::integer)\n` +
  `    AS planned_assertions\n` +
  `  FROM expanded_output\n` +
  `  WHERE line ~ '^1\\.\\.\\d+$'\n` +
  `), assertion_state AS (\n` +
  `  SELECT\n` +
  `    count(*) FILTER (WHERE line ~ '^ok\\s+\\d+(?:\\s|$)')::bigint\n` +
  `      AS passed_assertions,\n` +
  `    count(*) FILTER (WHERE line ~ '^not ok\\s+\\d+(?:\\s|$)')::bigint\n` +
  `      AS failed_assertions,\n` +
  `    count(*) FILTER (WHERE line ~ '^not ok\\s+\\d+(?:\\s|$)')::bigint\n` +
  `      AS not_ok_assertions,\n` +
  `    count(DISTINCT substring(\n` +
  `      line FROM '^(?:not )?ok\\s+(\\d+)'\n` +
  `    )::integer)::bigint AS distinct_assertion_numbers,\n` +
  `    min(substring(line FROM '^(?:not )?ok\\s+(\\d+)')::integer)\n` +
  `      AS first_assertion_number,\n` +
  `    max(substring(line FROM '^(?:not )?ok\\s+(\\d+)')::integer)\n` +
  `      AS last_assertion_number\n` +
  `  FROM expanded_output\n` +
  `  WHERE line ~ '^(?:not )?ok\\s+\\d+(?:\\s|$)'\n` +
  `), diagnostic_state AS (\n` +
  `  SELECT\n` +
  `    count(*)::bigint AS diagnostics_count,\n` +
  `    coalesce(\n` +
  `      jsonb_agg(line ORDER BY line, line_order),\n` +
  `      '[]'::jsonb\n` +
  `    ) AS diagnostics\n` +
  `  FROM expanded_output\n` +
  `  WHERE line <> ''\n` +
  `    AND line !~ '^1\\.\\.\\d+$'\n` +
  `    AND line !~ '^(?:not )?ok\\s+\\d+(?:\\s|$)'\n` +
  `)\n` +
  `SELECT\n` +
  `  plan.planned_assertions,\n` +
  `  assertions.passed_assertions,\n` +
  `  assertions.failed_assertions,\n` +
  `  assertions.not_ok_assertions,\n` +
  `  diagnostics.diagnostics_count,\n` +
  `  (\n` +
  `    plan.planned_assertions = 44\n` +
  `    AND assertions.passed_assertions = 44\n` +
  `    AND assertions.failed_assertions = 0\n` +
  `    AND assertions.not_ok_assertions = 0\n` +
  `    AND assertions.distinct_assertion_numbers = 44\n` +
  `    AND assertions.first_assertion_number = 1\n` +
  `    AND assertions.last_assertion_number = 44\n` +
  `    AND diagnostics.diagnostics_count = 0\n` +
  `  ) AS passed,\n` +
  `  diagnostics.diagnostics\n` +
  `FROM plan_state AS plan\n` +
  `CROSS JOIN assertion_state AS assertions\n` +
  `CROSS JOIN diagnostic_state AS diagnostics;\n\n`;

let generated = source.replace(
  'SET LOCAL search_path = public, extensions;',
  tableSetup,
);
generated = generated.replace(
  'SELECT plan(44);',
  `${capturePrefix}SELECT plan(44);`,
);
generated = generated.replace(assertionPattern, `${capturePrefix}SELECT `);
generated = generated.replace(
  'SELECT * FROM finish();',
  `RESET ROLE;\n\n${capturePrefix}SELECT * FROM finish();`,
);
/* Use a callback so regex end anchors such as `$' are not replacement tokens. */
generated = generated.replace('ROLLBACK;', () => aggregation + 'ROLLBACK;');

const header = `/*\n` +
  `  AUTO-GENERATED evidence-safe SQL Editor harness. DO NOT EDIT.\n` +
  `  Source: ${sourceRelative}\n` +
  `  Frozen source SHA-256: ${expectedSourceHash}\n` +
  `  Unchanged candidate SHA-256: ${candidateHash}\n` +
  `  Assertion semantics are unchanged; TAP text is captured and aggregated.\n` +
  `*/\n\n`;
const expected = header + generated;
const outputPath = resolve(root, outputRelative);

assert.equal((expected.match(/SELECT plan\(44\);/g) ?? []).length, 1);
assert.equal((expected.match(/SELECT \* FROM finish\(\);/g) ?? []).length, 1);
assert.equal((expected.match(assertionPattern) ?? []).length, 44);
assert.equal((expected.match(
  /GRANT INSERT ON TABLE pg_temp\.phase1c_migration_31_tap_output/g,
) ?? []).length, 1, 'Expected one temp-table-only INSERT grant');
assert.doesNotMatch(expected,
  /GRANT\s+[^;]*\s+ON\s+(?:TABLE\s+)?public\./i,
  'Evidence harness must not grant privileges on persistent public objects');
assert.match(expected,
  /RESET ROLE;\n\nINSERT INTO pg_temp\.phase1c_migration_31_tap_output \(tap_line\)\nSELECT \* FROM finish\(\);/,
  'Role must be restored immediately before finish() capture');

if (checkOnly) {
  const actual = normalize(readFileSync(outputPath, 'utf8'));
  assert.equal(actual, expected,
    `${outputRelative} is stale; regenerate it locally`);
  console.log(`Verified ${outputRelative} (${sha256(actual)}).`);
} else {
  writeFileSync(outputPath, expected, 'utf8');
  console.log(`Generated ${outputRelative} (${sha256(expected)}).`);
}
