# Phase 1C migration 30 disposable qualification result

Date: 2026-09-04  
Target: `DELETE-ME-CoachFlow-Rehearsal`  
Target ref: `wawvjwniavdmnzyozlbj`  
Production ref (forbidden and unused): `hcmkxgdavtxeeekvucis`  
Verdict: **QUALIFIED / GO for production read-only preflight**

## Frozen inputs

| Artifact | Final SHA-256 |
| --- | --- |
| Migration 30 candidate | `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91` |
| Adapted atomic bundle | `8dc1131481208f0975298b2026ad58d01322b930a12ad8bb18a74ac15bdab494` |
| Adapted checkpoints | `293f25594a37e7e29172deac1102d6c83b308639df4747a33ad0d860c41777d6` |
| Corrected runtime pgTAP suite | `8287653c91f7e16a0aef2df2af748c6fac7eb7cdc416edcc20148db85fdeda5b` |

Pre-write composition gate:

```text
candidate SHA matches pinned = true
exact candidate embedding count = 1
migration 29 CREATE POLICY count = 0
migrations 1-28 initial-schema CREATE count = 0
ledger DML count = 0
production ref count = 0
candidate CREATE POLICY count = 12
candidate DROP POLICY count = 3
```

## Pre-write disposable state

The target was addressed explicitly as `wawvjwniavdmnzyozlbj` in every remote
command. The migration 29 post-apply verifier returned 7/7 PASS. The immediate
pre-write guard reported:

```text
ledger_count = 28
exactly_migrations_1_to_28 = true
migration_29_ledger_present = false
migration_30_ledger_present = false
legacy_target_policy_count = 3
migration_30_policy_count = 0
auth_user_count = 1
```

## Atomic apply

The adapted bundle was executed once and returned exit code 0 with this control
state:

```text
check_name = hosted_candidate_20260904120000_ledger_1_28_manual_29
candidate_sha256 = 5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91
auth_users = 1
ledger_count = 28
first_version = 20260526000000
last_version = 20260812120000
migration_29_ledger_count = 0
migration_30_ledger_count = 0
public_policy_count = 33
target_policy_count = 12
```

The ledger was not modified.

## Hosted checkpoints

All four adapted checkpoints passed:

1. `01_disposable_ledger_exact_1_to_28`: PASS;
2. `02_candidate_policy_matrix`: PASS, 12 policies, matrix difference 0,
   fingerprint `ea0184ded73e8ffc416946ef82e27d28`;
3. `03_cross_reference_integrity`: PASS, invalid reference count 0;
4. `04_fk_actions_unchanged`: PASS, valid FK count 4, invalid FKs empty.

## Runtime pgTAP

### Initial run: test-harness failure

The initial suite declared 56 assertions and completed its rollback, but
`finish()` returned:

```text
# Looks like you failed 6 tests of 56
```

Result: 50 passed, 6 failed. The required zero-diagnostic result was not met in
that run.

Static localization found exactly six uses of the two-argument
`throws_ok(sql, text)` overload, matching the six failures:

1. missing workout template;
2. missing current exercise;
3. NULL non-null current exercise;
4. missing original exercise;
5. missing hidden exercise;
6. NULL non-null hidden exercise.

A rollback-only catalog probe of the installed pgTAP implementation confirmed:

```sql
CREATE OR REPLACE FUNCTION extensions.throws_ok(text, text)
...
IF octet_length($2) = 5 THEN
  RETURN throws_ok($1, $2::char(5), NULL, NULL);
ELSE
  RETURN throws_ok($1, NULL, $2, NULL);
END IF;
```

The second argument is interpreted as an expected SQLSTATE or exact exception
message, not as the test description. Those six assertions therefore compared
real FK/NOT NULL errors to their prose descriptions.

The remaining 50 assertions passed, covering own custom and canonical targets,
foreign custom denial, workout and parent ownership, INSERT/UPDATE protections,
foreign parent denial, anonymous denial, hidden-exercise upsert, historical
substitution lineage/readability, policy catalog, column nullability and FK
actions. Nullable `workouts.template_id` and `original_exercise_id` allow paths
passed. This initial result remains recorded as a test-harness failure and is
not represented as a candidate failure.

### Test-only correction and evidence-safe run

Only the six affected assertions were corrected to the explicit pgTAP form
`throws_ok(sql, '42501', NULL, description)`. The migration 30 candidate was not
changed between runs. The corrected suite SHA-256 is
`8287653c91f7e16a0aef2df2af748c6fac7eb7cdc416edcc20148db85fdeda5b`.

The corrected suite was run manually in the disposable SQL Editor. Its saved
evidence-safe final result is:

```text
planned_assertions = 56
passed_assertions = 56
failed_assertions = 0
not_ok_assertions = 0
diagnostics_count = 0
passed = true
diagnostics = []
```

Result: **56/56 PASS**, zero `not ok`, and no diagnostics.

Exact result evidence:
`supabase/attestation/evidence/phase_1c_migration_30_disposable_20260904/corrected-pgtap-sql-editor-result.md`

## Qualification invariants

The runtime transaction rolled back successfully. Residue counts were all zero
for the `c1000000-*` auth, client, exercise, template, workout,
workout-exercise and hidden-exercise fixtures.

After the rollback and final qualification:

- adapted migration 30 checkpoints remained 4/4 PASS;
- invalid cross-references remained 0;
- all four FK actions remained valid;
- migration 29 verifier remained 7/7 PASS;
- migration 29 WTE references remained 24 valid / 0 invalid;
- migration 29 policy fingerprints remained unchanged;
- ledger remained exact migrations 1–28;
- the migration candidate, bundle and checkpoints remained unchanged;
- the test changed only for the reviewed six-assertion harness correction.

The apply bundle contains no application-data DML, and no unexpected data
rewrite was observed.

## Verdict

**QUALIFIED. GO for production read-only preflight.**

Atomic apply, all four hosted checkpoints, migration 29 regression checks,
catalog/data invariants and the corrected 56-assertion runtime gate all passed.
This authorizes only the next production **read-only preflight**. It is not
authorization to apply migration 30 in production.
