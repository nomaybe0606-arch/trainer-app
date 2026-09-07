# Migration 31 production cutover runbook

Status: **PACKAGE PREPARED; PRODUCTION APPLY NOT EXECUTED**  
Production project: `coachFlow`  
Production ref: `hcmkxgdavtxeeekvucis`  
Forbidden disposable ref: `wawvjwniavdmnzyozlbj`  
Migration version: `20260904130000`

Before every SQL Editor Run, verify that the Dashboard project ref is exactly
`hcmkxgdavtxeeekvucis`. SQL cannot independently expose the Supabase project
ref. Run every file in full; never run only a highlighted selection.

## Frozen package

| Artifact | SHA-256 |
| --- | --- |
| Migration candidate | `ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e` |
| Approved production preflight | `fac3f5f1087062e84747f9b9a82488917a794073d14b4419b9853b39823c00e9` |
| Production apply bundle | `6b55fae21e06583dd01c53a19fc55d54ae063ae39f03efb7859e51a77ad543f7` |
| Post-apply verifier before ledger repair | `e3382f0dd7a1f9dd1f6d152831efa59594fd4866b01c29065ca321a5dbe7f0f9` |
| Metadata-only ledger repair | `3bc16a0396bc4d23431186eb85b1b0615b62e60dd7af47605ec01d7241dd1f4e` |
| Post-ledger verifier | `34c870c00870ddf2b95b78f8cac128f41989813b6f13935b26dfd54f9994e34e` |

The apply bundle contains the frozen candidate exactly once inside one explicit
transaction. It contains no SQL from migrations 1-30 and no migration-ledger
DML. The only ledger write in this package is the single guarded INSERT in the
separate metadata-only ledger repair.

## Required prior evidence

- Disposable qualification: atomic apply PASS, postapply 6/6 PASS, pgTAP 44/44
  PASS, concurrency C1-C4 PASS, cleanup PASS, temporary pg_cron removed,
  baseline restored, final residue 0/0/0/0.
- Production preflight: 9/9 PASS, every `invalid_count=0`, every `passed=true`,
  and every `preflight_go=true`.

If either evidence set is absent or ambiguous, STOP.

## 1. Apply factual migration

Run:

`supabase/cutover/20260904130000_production_apply.sql`

Expected single row:

- `checkpoint = migration_31_candidate_applied_factually`
- `candidate_sha256 = ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e`
- `validator_function_present = true`
- `validator_trigger_present = true`
- `migration_31_ledger_count = 0`
- `passed = true`

The transaction installs only the frozen validator function, its trigger, and
the candidate's function EXECUTE restrictions. It performs no data rewrite and
does not update the ledger.

Clear SQL error: STOP. Do not rerun APPLY and do not repair the ledger.

Timeout, connection loss, or ambiguous result: STOP and do not repeat APPLY.
Run only step 2 to determine factually whether the transaction committed.

## 2. Post-apply factual verification

Run:

`supabase/cutover/20260904130000_production_postapply_before_ledger.sql`

Expected one result set with seven rows and columns:

`checkpoint | invalid_count | passed | details | postapply_go`

Require every row to have `invalid_count=0`, `passed=true`, and
`postapply_go=true`. The ledger checkpoint must show exact migrations 1-30 and
migration 31 absent. The other six checkpoints verify:

- unchanged similarity column/FK/index/RLS;
- SECURITY DEFINER validator, fixed `pg_catalog` search path, qualified owner,
  and no EXECUTE privilege for PUBLIC, `anon`, or `authenticated`;
- exact validator-trigger shape and intact updated-at trigger;
- zero invalid committed similarity relationships;
- migration 29 policy/WTE regression PASS;
- migration 30 policy/FK/reference regression PASS.

Any SQL error, nonzero `invalid_count`, false `passed`, false `postapply_go`, or
missing row: STOP. Do not run step 3.

## 3. Metadata-only ledger repair

Run only after an unambiguous step-2 PASS:

`supabase/cutover/20260904130000_metadata_only_ledger_repair.sql`

This file does not rerun migration SQL. It locks only
`supabase_migrations.schema_migrations`, verifies the exact three-column and
primary-key shape, requires the ledger to contain all and only migrations 1-30,
requires migration 31 to be absent, inserts exactly:

- `version = 20260904130000`
- `statements = ARRAY[]::text[]`
- `name = harden_similar_exercise_integrity`

It then verifies exact migrations 1-31 before COMMIT.

Expected single row after COMMIT:

- `ledger_count = 31`
- `first_version = 20260526000000`
- `last_version = 20260904130000`
- `migration_31_count = 1`
- `passed = true`

Clear SQL error or false result: STOP. Do not retry, edit, delete, or otherwise
repair ledger rows.

Timeout, connection loss, or ambiguous result: do not repeat the repair. Run
only step 4 to determine the committed factual and ledger state.

## 4. Post-ledger verification

Run:

`supabase/cutover/20260904130000_production_post_ledger_verification.sql`

Expected one result set with seven rows and columns:

`checkpoint | invalid_count | passed | details | post_ledger_go`

Require every row to have `invalid_count=0`, `passed=true`, and
`post_ledger_go=true`. The ledger checkpoint must prove exact migrations 1-31,
migration 31 exactly once, no missing/unexpected version, and no duplicate. The
same six factual checkpoints from step 2 must remain PASS.

Any error, missing row, nonzero `invalid_count`, or false boolean: STOP. Do not
reapply migration 31 and do not mutate the ledger.

## Completion criteria

Production rollout can be recorded complete only when all of the following are
saved as runtime evidence:

1. approved production preflight 9/9 PASS;
2. apply checkpoint PASS with ledger count for migration 31 still zero;
3. post-apply verifier 7/7 PASS with exact ledger 1-30;
4. metadata-only ledger repair result `31 / 20260526000000 /
   20260904130000 / 1 / true`;
5. post-ledger verifier 7/7 PASS with exact ledger 1-31;
6. migration 29 and 30 regressions remain PASS and invalid similarity count is
   zero.

Package preparation or partial runtime output must not be recorded as rollout
success.

## Evidence paths after successful runtime rollout

Create these records only after all completion criteria pass; do not prefill
them with assumed results:

- `supabase/attestation/evidence/phase_1c_migration_31_production_preflight_20260905/preflight-result.json`
- `supabase/attestation/evidence/phase_1c_migration_31_production_20260905/README.md`
- `supabase/attestation/evidence/phase_1c_migration_31_production_20260905/production-cutover-result.md`
- `supabase/attestation/evidence/phase_1c_migration_31_production_20260905/ledger-final-31.md`
- `supabase/attestation/PHASE_1C_MIGRATION_31_PRODUCTION_ROLLOUT_ATTESTATION.md`

Do not use Supabase CLI migration commands, replay migrations 1-30, disable
triggers, modify policies manually, or touch the disposable project during this
cutover.
