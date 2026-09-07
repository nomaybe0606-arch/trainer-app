# Migration 32 disposable qualification

Target only: `DELETE-ME-CoachFlow-Rehearsal`
(`wawvjwniavdmnzyozlbj`). Production `hcmkxgdavtxeeekvucis` is forbidden.

The disposable intentionally preserves its exact migrations 1-28 ledger
baseline. Migrations 29-32 are factually applied for qualification and remain
ledger-absent. Do not insert any qualification-only version into this ledger.

Run order:

1. Re-check the Dashboard project name/ref, then run the whole canonical file
   `../../migrations/20260906120000_transactional_workout_mutations.sql`.
   Require `Success. No rows returned`. Do not rerun it.
2. Run `00_postapply_verify.sql`. Require exactly 3 rows, each with
   `invalid_count=0`, `passed=true`, and `postapply_go=true`.
3. Run `../../tests/database/transactional_workout_mutations.test.sql` as one
   whole file. Require `1..29`, all 29 assertions `ok`, and no `not ok` row.
   The file ends in `ROLLBACK`; it must leave no fixtures or test triggers.
4. From a local terminal, pipe the disposable API-key JSON directly to the
   hosted harness without saving or printing keys:

   `npx supabase projects api-keys --project-ref wawvjwniavdmnzyozlbj --output json | node supabase/rehearsal/20260906120000_m32/hosted_rpc_qualification.mjs`

   Require `target_ref=wawvjwniavdmnzyozlbj`, `production_touched=false`,
   `all_passed=true`, and cleanup completion. Do not preserve credentials.
5. Run `01_ledger_baseline_readonly.sql`. Require exactly one row with
   `invalid_count=0`, `passed=true`, and `baseline_go=true`. Details must show
   exact ledger 1-28 and zero rows for qualification-only migrations 29-32.
6. Run `02_final_readonly_verify.sql`. Require exactly five rows, each with
   `invalid_count=0`, `passed=true`, and `qualification_go=true`. This verifies
   the unchanged exact 1-28 ledger baseline, RPC security/ACL gates, and
   residue `0 / 0 / 0 / 0 / 0`.

STOP on any SQL error, failed assertion, unexpected RPC error, cleanup residue,
or ledger mismatch. Never continue to a production preflight from a partial or
failed disposable result.
