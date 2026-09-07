# Migration 32 production preflight runbook

Status: **PREFLIGHT PACKAGE PREPARED; PRODUCTION PREFLIGHT NOT YET EXECUTED**.

Production: `coachFlow` (`hcmkxgdavtxeeekvucis`). Disposable: `wawvjwniavdmnzyozlbj`.

This package does not authorize applying Migration 32, changing the production ledger, deploying the frontend, or changing Supabase Dashboard settings.

## Frozen inputs

| Migration | File | SHA-256 |
|---|---|---|
| 29 | `supabase/migrations/20260813120000_harden_global_content_rls.sql` | `c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d` |
| 30 | `supabase/migrations/20260904120000_harden_workout_cross_reference_integrity.sql` | `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91` |
| 31 | `supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql` | `ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e` |
| 32 | `supabase/migrations/20260906120000_transactional_workout_mutations.sql` | `5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084` |

The repository has an existing dirty worktree from the completed audit/remediation work. Integrity is therefore governed by these frozen hashes and the canonical bundle checker, not by an assertion that the whole worktree is clean. No migration 29–32 file was modified while preparing this package.

The qualified frontend calls exactly these RPCs:

- `save_workout_plan_atomic(...)`
- `reschedule_workout_atomic(...)`
- `replace_remaining_workout_sets_atomic(...)`

The canonical manual bundle contains migrations 1–32 in order. The current local `check:db` and Migration 32 integration checks pass.

## Static migration analysis

Migration 32 contains:

- one read-only/precondition `DO` block;
- three `CREATE FUNCTION` statements for the exact RPC signatures above;
- `REVOKE ALL` from `PUBLIC` and `anon` on only those functions;
- `GRANT EXECUTE` to `authenticated` on only those functions;
- three function comments;
- one read-only/postcondition `DO` block.

It contains no application-table DDL, data rewrite, migration-ledger DML, extension change, trigger creation, or destructive `DROP`. Function bodies are installed but not invoked by the migration.

Expected lock/risk profile:

- brief catalog/object locks while functions and their ACLs/comments are created;
- no migration-body scan or rewrite of workout application tables;
- no intentional application-table lock;
- a concurrent caller cannot use a function until its transaction commits;
- no irreversible migration step is present because PostgreSQL function DDL/ACL changes are transactional when run in one explicit transaction.

Any future production apply must be a separately reviewed, operator-driven package that executes the frozen candidate in one explicit transaction. That package is not prepared or authorized here.

## Verifiers and exact success criteria

### 1. Pre-apply

File: `supabase/cutover/20260906120000_production_preflight_readonly.sql`

Expected one result set with 9 rows:

`checkpoint | invalid_count | passed | details | preflight_go`

Success requires every row to have `invalid_count = 0`, `passed = true`, and `preflight_go = true`. In particular, the ledger must be exact migrations 1–31, Migration 32 must be absent, all three future RPC names must be absent without conflicting overloads, and all schema/data/dependency gates must pass.

### 2. Immediate post-apply (future rollout only)

File: `supabase/cutover/20260906120000_production_postapply_before_ledger.sql`

Expected one result set with 7 rows:

`checkpoint | invalid_count | passed | details | postapply_go`

Success requires every row to have `invalid_count = 0`, `passed = true`, and `postapply_go = true`. The production ledger must still be exact 1–31 with Migration 32 absent. The three functions, hardened definitions, ownership assumptions and ACLs must be factual, with schema/data and migrations 29–31 regressions still passing.

### 3. Final verification (future rollout only)

File: `supabase/cutover/20260906120000_production_post_ledger_verification.sql`

Expected one result set with 6 rows:

`checkpoint | invalid_count | passed | details | final_go`

Success requires every row to have `invalid_count = 0`, `passed = true`, and `final_go = true`. It additionally requires an exact migrations 1–32 ledger and exactly one Migration 32 metadata row named `transactional_workout_mutations` with an empty `statements` array.

No metadata-only ledger-repair script is included in this preflight-only package.

## Abort criteria

Stop immediately if any of the following occurs:

- the operator cannot independently confirm project `coachFlow` and ref `hcmkxgdavtxeeekvucis`;
- any verifier returns the wrong row/column shape, any `invalid_count` is nonzero, any `passed`/aggregate gate is false, or the statement errors;
- the pre-apply ledger is not exact 1–31 or Migration 32 is already present;
- any M32 function name/signature already exists;
- schema, FK, RLS, index, ownership/auth, tenant/reference, ordering, schedule collision, or migrations 29–31 regression checks fail;
- the candidate hash differs from the frozen value.

If a future apply fails before commit inside the required explicit transaction, confirm rollback and do not retry blindly. If apply commits but the immediate post-apply verifier fails, stop: do not deploy the frontend and do not write the ledger. Preserve the factual state for investigation.

Dropping or replacing only the three M32 functions may be technically possible only after confirming no traffic, dependencies, or partial ledger action. It is not an automatic rollback and is not authorized by this runbook. No data/schema rollback is needed for application tables because M32 does not alter them.

## Pending separate production-readiness checks

These remain outside Migration 32:

- Auth configuration;
- production frontend ref/environment;
- backup/PITR;
- monitoring/logging;
- incident ownership.

## Operator checklist

In the Supabase SQL Editor for `coachFlow` (`hcmkxgdavtxeeekvucis`), run the entire `supabase/cutover/20260906120000_production_preflight_readonly.sql` once and return its single result set; at any deviation from 9/9 zero-invalid PASS/GO, **STOP**.

