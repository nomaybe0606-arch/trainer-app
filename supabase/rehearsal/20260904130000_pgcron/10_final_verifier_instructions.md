# Migration 31 temporary pg_cron concurrency qualification

Disposable only: `DELETE-ME-CoachFlow-Rehearsal`
(`wawvjwniavdmnzyozlbj`). Production `hcmkxgdavtxeeekvucis` is forbidden.
Before every Run, re-check the project name/ref shown by the Dashboard. SQL cannot
independently expose a Supabase project ref.

Candidate SHA-256:
`ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e`.

## Normal run order and gates

Run one whole file at a time. Never highlight/run only part of a file.

1. `00_preinstall_and_install.sql`
   - This is the only install step and contains exactly
     `CREATE EXTENSION pg_cron;` (no `CASCADE`).
   - Require the displayed refs to be disposable/forbidden as above and all
     `pg_cron_installed`, `cron_schema_present`, `baseline_saved` values `true`.
2. `01_postinstall_verify.sql`
   - Require 7/7 rows `passed=true` and every row `postinstall_go=true`.
   - The transaction probe must show two phases from one cron PID, different
     from the SQL Editor PID, and a successful cron run. This proves that the
     worker can commit/reopen transactions before fixtures are created.
3. `02_concurrency_setup.sql`
   - Require `exercise_fixtures=8`, `auth_fixtures=1`,
     `derived_auth_fixtures=2`, `cron_jobs=0`. The two derived rows are the
     expected signup-trigger rows in `trainer_profiles` and `user_roles`.
4. `03_run_c1.sql`
   - Require `scenario_pass=true`, `committed_invariant_valid=true`,
     `worker_pid_count=2`. STOP and save its evidence before C2.
5. `04_run_c2.sql`: require the same `true / true / 2` result.
6. `05_run_c3.sql`: require the same `true / true / 2` result.
7. `06_run_c4.sql`: require the same `true / true / 2` result.
8. `07_concurrency_results.sql`
   - Export/save the full first result set before cleanup.
   - Require four rows with `passed=true`, `invariant_valid=true`, PID count 2,
     and `concurrency_all_passed=true`; require the second result to be 0.
9. `08_cleanup.sql`
   - Run only after C1-C4 PASS evidence has been saved.
   - Require `0 / 0 / 0 / 0 / 0 / 0 / true`: qualification jobs, exercise
     residue, auth residue, derived auth residue, active workers, helper
     relations except baseline, and `concurrency_all_passed`.
10. `09_drop_pgcron_and_verify_baseline.sql`
    - This removes the helper schema first and executes exactly
      `DROP EXTENSION pg_cron;` without `CASCADE`, in one fail-closed
      transaction. A mismatch rolls the whole teardown transaction back.
    - Require `baseline_restored`, `pg_cron_absent`, `cron_schema_absent`, and
      `helper_schema_absent` all `true`.
11. Run `../../preflight/20260904130000_similar_exercise_postapply.sql`.
    Require all 6 checkpoints PASS and `all_passed=true`.
12. Run the final residue queries below and require `0 / 0 / 0 / 0`.

Normal runtime is roughly 1-3 seconds for the worker probe and 7-10 seconds per
scenario because the conflicting statement intentionally reaches a 6-second
`lock_timeout`. Each scenario has a 45-second fail-closed controller deadline.

## Frozen scenario expectations

| Scenario | Holder action | Concurrent attempt | Required retry |
|---|---|---|---|
| C1 | A assigns target and holds its lock | B reclassification: observed block, then `55P03` | after A commits, B reclassification gets exact generic `23514` |
| C2 | B reclassifies target and holds lock | A assignment: observed block, then `55P03` | after B commits, A assignment gets exact generic `23514` |
| C3 | A assigns target and holds its lock | B deletion: observed block, then `55P03`; `40P01` is accepted only here | after rollback/release, B deletion succeeds and FK sets source to NULL |
| C4 | B deletes target and holds lock | A assignment: observed block, then `55P03` | after B commits, A assignment gets exact generic `23514` |

Every `23514` must equal
`Similar exercise relationship violates canonical target integrity` and must not
contain the supplied target UUID, trainer UUID, `owner`, or `trainer`.

Each scenario fails unless runtime evidence proves: one stable PID for worker A,
one stable PID for worker B, A PID differs from B PID, both differ from the
controller PID, `pg_blocking_pids(waiter_pid)` contains the holder PID, the
expected SQLSTATE/retry occurred, and the final committed invariant is valid.

## Failure path

On any SQL error, false gate, unexpected SQLSTATE, missing blocking evidence,
ambiguous timeout, or scenario failure:

1. STOP. Do not run the next normal-stage file and do not rerun the scenario.
2. Save/export all available SQL Editor output and evidence rows.
3. Run `98_abort_cleanup.sql`; require `0 / 0 / 0 / 0 / 0`.
4. Run `09_drop_pgcron_and_verify_baseline.sql`; require all four booleans true.
5. Run the existing post-apply verifier and final residue queries.

If abort cleanup itself cannot prove quiescence or baseline identity, STOP with
the exact error. Do not use `CASCADE`, disable event triggers, manually repair
platform ACL/default ACL, touch the ledger, or proceed to production.

## Final read-only residue checks

```sql
SELECT count(*)::bigint AS exercise_residue
FROM public.exercise_library WHERE id::text LIKE 'c1310000-%';

SELECT count(*)::bigint AS auth_residue
FROM auth.users WHERE id::text LIKE 'c1310000-%';

SELECT
  (SELECT count(*) FROM public.trainer_profiles
    WHERE id::text LIKE 'c1310000-%')
  + (SELECT count(*) FROM public.user_roles
    WHERE user_id::text LIKE 'c1310000-%') AS derived_auth_residue;

SELECT count(*)::bigint AS invalid_similarity_count
FROM public.exercise_library source
LEFT JOIN public.exercise_library target
  ON target.id=source.similar_exercise_id
WHERE source.similar_exercise_id IS NOT NULL AND NOT (
  source.trainer_id IS NOT NULL AND source.is_custom
  AND source.similar_exercise_id IS DISTINCT FROM source.id
  AND target.trainer_id IS NULL AND NOT target.is_custom
);
```

Only actual C1-C4 PASS, exact teardown restoration, final 6/6 PASS, and residue
`0 / 0 / 0 / 0` can support a later `MIGRATION 31 DISPOSABLE QUALIFICATION:
QUALIFIED` verdict. Preparing this package does not qualify the migration.
