# Phase 1C migration 30 candidate qualification

Status: **QUALIFIED on disposable; corrected runtime 56/56 PASS**  
Candidate: `20260904120000_harden_workout_cross_reference_integrity.sql`  
Candidate SHA-256: `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91`  
Production authorization: **none**

## Candidate scope

The candidate replaces three permissive `FOR ALL` policies with twelve
authenticated command-specific policies:

- four on `public.workouts`;
- four on `public.workout_exercises`;
- four on `public.trainer_hidden_exercises`.

INSERT and UPDATE validate the owned source/parent and these target rules:

- `workouts.template_id`: NULL, own canonical private template, or canonical
  database-owned global template;
- `workout_exercises.exercise_id`: own custom or canonical system exercise;
- `workout_exercises.original_exercise_id`: NULL, own custom, or canonical
  system exercise;
- `trainer_hidden_exercises.exercise_id`: own custom or canonical system
  exercise.

It creates no function, trigger, constraint, table, column or index. It performs
no INSERT, UPDATE or DELETE and does not change any FK action or column
nullability. `exercise_library.similar_exercise_id` is out of scope.

## Frozen files

1. `supabase/migrations/20260904120000_harden_workout_cross_reference_integrity.sql`
2. `supabase/preflight/20260904120000_cross_reference_integrity.sql`
3. `supabase/preflight/20260904120000_production_postapply.sql`
4. `supabase/rehearsal/hosted_apply_30_candidate.sql`
5. `supabase/rehearsal/hosted_candidate_30_checkpoints.sql`
6. `supabase/rehearsal/hosted_apply_30_candidate_ledger_1_28_manual_29.sql`
7. `supabase/rehearsal/hosted_candidate_30_ledger_1_28_checkpoints.sql`
8. `supabase/tests/database/rls_workout_cross_references.test.sql`
9. `scripts/generate-phase1c-rehearsal-bundle.mjs`
10. `scripts/check-phase1c-candidate.mjs`

The hosted apply file is generated from the canonical migration and embeds the
candidate hash. It is disposable-only and must never be used against production.
The original hosted apply file remains the physical-ledger-absent workflow. The
`ledger_1_28_manual_29` variant is a separate generated workflow for the
observed disposable state and does not supersede it silently.

## Explicit assumptions and gates

1. Canonical global templates are exactly `trainer_id IS NULL AND is_global =
   true`, consistent with migration 29. Their category is not used as an
   additional target predicate because existing canonical global rows are
   already protected by migration 29.
2. An own private template must have the same trainer, `is_global = false`, and
   `lower(btrim(category)) <> 'global'`.
3. This candidate does **not** require a client-scoped template's `client_id` to
   equal the workout's `client_id`. That possible product rule remains
   unresolved and is not silently introduced here.
4. Archived own custom exercises remain permitted reference targets. This
   preserves historical and substitution records; the application continues to
   filter them from normal new selections.
5. Existing production reference validity is unknown. Disposable qualification
   cannot replace an authorized production read-only preflight.

Assumptions 3 and 4 must be product-reviewed before production qualification.
They do not block testing the candidate's declared narrow semantics on a
disposable database.

## Static freeze

From the repository root:

```powershell
npm.cmd run db:phase1c-bundle
npm.cmd run db:bundle
npm.cmd run check:phase1c
(Get-FileHash -Algorithm SHA256 -LiteralPath `
  'supabase\migrations\20260904120000_harden_workout_cross_reference_integrity.sql').Hash.ToLowerInvariant()
```

Required result:

- candidate hash equals the value at the top of this document;
- canonical migration count is 30;
- generated disposable bundle embeds the exact candidate;
- migration contains twelve CREATE POLICY and three DROP POLICY operations;
- no similar-exercise, trigger/function, constraint/FK, or data-rewrite scope;
- runtime plan contains exactly 56 assertions.

## Disposable qualification procedure

### 1. Establish the exact post-migration-29 disposable baseline

Use only a clean local stack or the previously documented disposable SQL Editor
workflow through migration 29. The hosted migration-30 bundle requires:

- migration 29's exact twelve-policy content matrix;
- the three legacy `FOR ALL` policies for workouts/workout exercises/hidden
  exercises;
- exactly one synthetic auth user;
- a physically absent migration ledger, matching the hosted SQL Editor workflow.

If any guard fails, stop. Do not edit the generated bundle or repair the target
in place.

### 2. Confirm the disposable guard and candidate preflight

Do not run the production preflight on this hosted workflow: it intentionally
requires a real ledger containing exactly migrations 1–29, while the disposable
SQL Editor workflow intentionally has no ledger. The generated candidate bundle
contains its own exact disposable-state guard, followed by the canonical
migration's catalog and data preflight. Every invalid/missing/foreign/noncanonical
count must be zero.

### 3. Apply the candidate only to the disposable target

Run the complete generated file with no SQL Editor selection:

`supabase/rehearsal/hosted_apply_30_candidate.sql`

The bundle guards the baseline, executes the exact canonical candidate inside
one transaction, verifies twelve policies and zero invalid references, commits,
and emits `hosted_candidate_20260904120000_empty_ledger`.

Required control values:

- `candidate_sha256` equals the frozen hash;
- `ledger_relation` is NULL;
- `auth_users = 1`;
- `target_policy_count = 12`.

On exception, timeout, missing control row, or uncertain client outcome, do not
rerun. Use only read-only checkpoints to determine state.

### 4. Run read-only post-apply checks

Run and export both:

- `supabase/rehearsal/hosted_candidate_30_checkpoints.sql` — all four rows PASS;
- `supabase/preflight/20260904120000_production_postapply.sql` — all six rows PASS.

The post-apply reference fingerprint must exactly equal the corresponding
preflight reference content. Only the three target policy fingerprints may
change. The similarity FK, exercise policy set and exercise update trigger must
remain unchanged.

### 5. Run rollback-isolated runtime qualification

Run:

`supabase/tests/database/rls_workout_cross_references.test.sql`

Required output:

- TAP plan `1..56`;
- 56 `ok`, zero `not ok`;
- `finish()` reports no failure;
- final ROLLBACK succeeds.

The suite covers own/system/foreign/missing/NULL targets, INSERT and UPDATE,
anonymous denial, cross-tenant parents, historical substitution lineage, hidden
exercise upsert, unchanged FK actions/nullability, and the exact policy catalog.

## Future production read-only gate

Before any separately authorized production cutover, run and export:

`supabase/preflight/20260904120000_cross_reference_integrity.sql`

All seven checkpoints must pass. In particular, the ledger must contain exactly
migrations 1–29 with migration 30 absent. Client-template mismatch remains an
informational count under this candidate's declared semantics. This future gate
is not part of the present local preparation and was not executed.

## Failure and recovery

No artifact automatically repairs data. Any invalid pre-existing row, catalog
drift, policy drift or FK drift is a hard stop requiring private investigation.
Candidate execution is transactional. Qualification fixtures are rollback-only.

A later operational rollback must be a new reviewed forward migration. Never
modify or reapply migration 29 or rewrite an already applied migration 30.

## Initial blocked attempt

The static freeze passed, including the exact pinned migration SHA-256. The
specified disposable target `wawvjwniavdmnzyozlbj` was then inspected using
strictly read-only queries with the project ref supplied explicitly.

The target has exactly one auth user, the migration 29 twelve-policy matrix and
the three expected legacy pre-migration-30 policies. However,
`supabase_migrations.schema_migrations` physically exists and contains exactly
migrations 1–28. This conflicts with the hosted bundle's mandatory
physical-ledger-absent guard.

Per the qualification procedure, execution stopped without running the atomic
apply, checkpoints or pgTAP suite. Migration 30 candidate policies remain
absent, proving that no partial candidate apply occurred. No database write was
performed, and production was not contacted.

Evidence:
`supabase/attestation/evidence/phase_1c_migration_30_disposable_20260904/qualification-blocked.md`

At that point the candidate was **NOT QUALIFIED** and the next production
preflight remained **NO-GO**.

Qualification may be restarted on a disposable target that satisfies the
documented baseline without in-place repair. The frozen candidate and tests
must remain unchanged.

## Adapted path for the observed disposable state

Subsequent read-only analysis established that the disposable ledger contains
exactly migrations 1–28 while migration 29 is factually applied:

- the migration 29 post-apply verifier returned 7/7 PASS;
- all twelve migration 29 policies are present;
- the three legacy pre-migration-30 source policies are present;
- no migration 30 candidate policy is present.

The minimal safe path is therefore to apply migration 30 only. Migration 29
must not be replayed, and migrations 1–28 must not be replayed.

Prepared apply artifact:
`supabase/rehearsal/hosted_apply_30_candidate_ledger_1_28_manual_29.sql`

Prepared matching read-only checkpoints:
`supabase/rehearsal/hosted_candidate_30_ledger_1_28_checkpoints.sql`

The new bundle validates exact ledger 1–28 and factual migration 29 state,
embeds the frozen migration 30 exactly once, applies it transactionally, leaves
the ledger untouched, and verifies the ledger remains exact 1–28. It contains
no migration 29 SQL, no migrations 1–28, and no ledger DML.

Adaptation evidence:
`supabase/attestation/evidence/phase_1c_migration_30_disposable_20260904/adapted-rehearsal-path.md`

The adapted bundle was executed exactly once against disposable ref
`wawvjwniavdmnzyozlbj`. Atomic apply passed, the ledger remained exact 1–28,
and all four hosted checkpoints passed:

- candidate policy matrix: 12 policies, zero differences;
- cross-reference invalid count: 0;
- FK actions: 4/4 valid;
- policy fingerprint: `ea0184ded73e8ffc416946ef82e27d28`.

The initial runtime pgTAP suite did not meet its mandatory gate. It planned 56
assertions and `finish()` reported `failed 6 tests of 56`, so that run was
50/56 rather than 56/56.

All six failures correspond to the suite's six two-argument
`throws_ok(sql, text)` calls for missing/NULL targets. A rollback-only catalog
probe confirmed that this pgTAP overload treats the second text as an expected
SQLSTATE or exact exception message, not as a description. FK and NOT NULL
catalog checks passed. The six affected assertions were subsequently corrected
without relaxing their expected SQLSTATE: they now use
`throws_ok(sql, '42501', NULL, description)`.

The runtime transaction rolled back: all fixture residue counts are zero.
Post-failure hosted checkpoints remained 4/4 PASS, and the migration 29 verifier
remained 7/7 PASS with 24 valid / 0 invalid WTE references. The migration
candidate, bundle and checkpoints were not changed. The corrected test suite
SHA-256 is
`8287653c91f7e16a0aef2df2af748c6fac7eb7cdc416edcc20148db85fdeda5b`.

The corrected suite was run manually through the disposable SQL Editor with an
evidence-safe final aggregation. The saved result confirms:

```text
planned_assertions = 56
passed_assertions = 56
failed_assertions = 0
not_ok_assertions = 0
diagnostics_count = 0
passed = true
diagnostics = []
```

The corrected runtime result is **56/56 PASS**. The candidate migration SHA-256
remained
`5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91`
between both runtime runs.

Qualification result evidence:
`supabase/attestation/evidence/phase_1c_migration_30_disposable_20260904/qualification-result.md`

Corrected SQL Editor result evidence:
`supabase/attestation/evidence/phase_1c_migration_30_disposable_20260904/corrected-pgtap-sql-editor-result.md`

## Final qualification verdict

**QUALIFIED. GO for production READ-ONLY preflight.**

This is not approval to apply migration 30 in production. Product decisions on
client-template binding and archived targets, plus the separately authorized
production read-only preflight, remain mandatory production gates.
