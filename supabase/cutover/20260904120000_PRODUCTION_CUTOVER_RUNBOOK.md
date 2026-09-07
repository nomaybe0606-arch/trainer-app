# Migration 30 production cutover runbook

Status: **READY FOR PRODUCTION CUTOVER PLANNING; APPLY NOT AUTHORIZED**  
Production project: `coachFlow`  
Production ref: `hcmkxgdavtxeeekvucis`  
Migration version: `20260904120000`

## Frozen artifacts

| Artifact | SHA-256 |
| --- | --- |
| Canonical migration | `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91` |
| SQL Editor apply package | `41cc5f3e0cf314d84c4a96d36a21c081653680c1b6e65ecc3400f4f510dd6152` |
| Post-apply verifier before ledger repair | `73f3c8a6394d7ed3aae0fb291e6eb48117a3f1c0f25c8768c7da83e371e1dc82` |
| Metadata-only ledger repair | `b584b333d7e5f99c951cff1186c906ee3f5c84b997c9605a51490dd74f716c60` |
| Post-ledger verifier | `ed41b51a587bbb9a42373f7b9e6eec5985b5840ed214edd4a93e6e18c3034417` |

Approved production preflight evidence:
`supabase/attestation/evidence/phase_1c_migration_30_production_preflight_20260904/preflight-result.json`

Evidence SHA-256:
`95ae5500f384426499948c167a91886c7912bacce3495ce4a2205073fd1a5ad8`

## Selected apply path

Use manual Supabase SQL Editor apply followed by a separate guarded
metadata-only ledger synchronization. Do not use `db push`, `migration up`,
`migration repair`, `db reset`, or replay migrations 1-29.

This path keeps factual policy deployment separate from ledger metadata,
allows factual verification before any ledger write, and avoids dependence on
the previously unstable CLI/network route. The apply file embeds the frozen
canonical migration exactly once inside an explicit transaction. It contains
no migration-ledger DML and no SQL from migrations 1-29.

## Hard execution order

Every file must be run in full, without an SQL Editor selection, against the
Dashboard project whose ref is exactly `hcmkxgdavtxeeekvucis`.

### 1. PRE-CUTOVER

1. Enter the approved maintenance window and stop avoidable concurrent writes.
2. Verify every frozen SHA-256 above locally.
3. Run the read-only preflight:
   `supabase/preflight/20260904120000_cross_reference_integrity.sql`.
4. Export the complete result. Require all seven checkpoints PASS, exact ledger
   1-29, migration 30 absent, and every invalid/missing/foreign count zero.

Any mismatch: **STOP**. Do not apply or repair anything.

### 2. APPLY

Run exactly:
`supabase/cutover/20260904120000_production_apply.sql`.

Expected factual changes only:

- enable RLS on `workouts`, `workout_exercises`, and
  `trainer_hidden_exercises` if not already enabled;
- drop the three superseded broad `FOR ALL` policies;
- create twelve authenticated command-specific policies.

The transaction includes the canonical candidate's locks and hard preflight.
It performs no application-data rewrite and no migration-ledger write.

Exception, timeout, or uncertain client outcome: **STOP**. Do not rerun APPLY.
Proceed only to the read-only factual verifier to determine whether the
transaction committed.

### 3. POST-APPLY FACTUAL VERIFICATION

Run exactly:
`supabase/cutover/20260904120000_production_postapply_before_ledger.sql`.

Require all seven checkpoints PASS. In particular:

- ledger remains exact 1-29 and migration 30 remains absent;
- the exact twelve migration-30 policies are present and all three broad
  policies are absent;
- migration-29 policy and WTE invariants remain valid;
- four FK actions/nullability contracts remain unchanged;
- all four cross-reference fingerprints still match the approved preflight;
- every invalid reference count is zero.

Any failure: **STOP**. Do not run the ledger repair.

### 4. LEDGER REPAIR

Only after step 3 passes, run exactly:
`supabase/cutover/20260904120000_metadata_only_ledger_repair.sql`.

The script locks only the ledger, requires its exact three-column/primary-key
shape, requires all and only migrations 1-29 with migration 30 absent, inserts
one row for `20260904120000`, and verifies exact ledger 1-30 before COMMIT.

Any failure: **STOP**. The transaction must roll back. Do not use CLI migration
repair and do not edit/delete existing ledger rows.

### 5. POST-LEDGER VERIFICATION

Run exactly:
`supabase/cutover/20260904120000_production_post_ledger_verification.sql`.

Require all seven checkpoints PASS and specifically:

- `ledger_count = 30`;
- first version `20260526000000`;
- last version `20260904120000`;
- `migration_30_count = 1`;
- exact migrations 1-30;
- factual migration-30 policies and every data/FK/migration-29 invariant still
  PASS.

Any failure: **STOP**. Do not mutate the ledger or reapply migration 30.

### 6. COMPLETE

Export the APPLY confirmation and both verification result sets, record their
hashes, and mark Phase 1C complete only after all prior stages pass.

## Recovery strategy

- Apply exception before COMMIT: rely on PostgreSQL transaction rollback; do
  not repair the ledger.
- Uncertain APPLY outcome: never retry blindly. Run only the factual verifier.
- Factual migration committed but post-apply verification fails: leave ledger
  at 1-29, preserve evidence, and prepare a separately reviewed forward
  recovery change. Do not perform automatic policy rollback.
- Ledger repair fails: its transaction rolls back; factual migration remains
  applied and ledger remains 1-29. Investigate the exact guard failure before
  any separately authorized action.
- Post-ledger verification fails: preserve all output and stop. Do not use
  migration repair, DELETE, or UPDATE to force the ledger into shape.

No recovery step is automatic. Any schema/RLS recovery requires a new reviewed
and explicitly authorized production procedure.
