# Migration 31 temporary pg_cron concurrency plan

Status: **plan only; pg_cron installation and C1-C4 are not authorized**.

Target is exclusively `DELETE-ME-CoachFlow-Rehearsal`
(`wawvjwniavdmnzyozlbj`). Production `hcmkxgdavtxeeekvucis` is forbidden.

Candidate SHA-256:
`ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e`.

## Safety decision

A temporary installation is technically viable because the observed server
already has the pg_cron library/settings/scheduler loaded and has parallel job
capacity. Installation is nevertheless a persistent database change: it adds
the extension catalog entry and the extension-owned `cron` schema/objects.
Dropping the extension later permanently removes all cron jobs.

Proceed only after a separately authorized install step and only when the
pre-install gate is 7/7 PASS with `preinstall_go = true`. A PASS does not itself
authorize installation.

## Frozen sequence

1. **PRE-INSTALL**
   - Operator verifies the Dashboard project name/ref out of band.
   - Run `20260904130000_pgcron_preinstall_safety_readonly.sql`.
   - Require 7/7 PASS, all `invalid_count = 0`, and `preinstall_go = true`.
   - Save ledger, extension, and similarity-data baseline fingerprints.
   - Run `../preflight/20260904130000_similar_exercise_postapply.sql` and
     require 6/6 PASS.
   - Any discrepancy is STOP. Do not install.

2. **INSTALL (future separately authorized stage)**
   - Use one guarded, atomic install bundle containing exactly
     `CREATE EXTENSION pg_cron;` (no `IF NOT EXISTS`, no `CASCADE`, no settings
     changes, no grants, and no migration-ledger writes).
   - Immediately verify the extension version, extension-owned objects,
     schedule/unschedule ACL, job catalogs, and a harmless independent-worker
     PID probe. If any check fails, STOP and use the cleanup path; do not start
     fixtures or C1-C4.

3. **HARNESS SETUP (future stage)**
   - Create only the reserved disposable schema
     `phase1c_m31_concurrency` with exact evidence/helper objects.
   - Use deterministic `c1310000-*` fixtures after proving zero collision.
   - Schedule exact named jobs owned by the SQL Editor role. Do not grant API
     roles access and do not write outside the reserved helper schema and exact
     fixture rows.
   - Helper/evidence objects must be persistent for the short run because cron
     backends cannot access another session's temporary tables.

4. **C1-C4 RUNTIME (future stage)**
   - Run the frozen races without semantic changes: assignment then target
     reclassification; reclassification then assignment; assignment then
     deletion; deletion then assignment.
   - Each scenario must record worker PID, timestamps, step, SQLSTATE, generic
     error text, lock-timeout/deadlock evidence, retry outcome, and committed
     invariant.
   - Require two distinct worker PIDs and PIDs different from the orchestrating
     SQL Editor backend. Use advisory barriers plus row locks; wall-clock timing
     alone is not evidence.
   - Accept `40P01` only for the documented C3 inversion and only with the
     mandatory retry and valid final state. Generic `23514` must disclose no
     supplied UUID, owner, or trainer identity.

5. **CAPTURE AND QUIESCE (future stage)**
   - Save the compact C1-C4 result set locally before cleanup.
   - Unschedule only the exact qualification job IDs/names.
   - Prove there are no active or queued qualification runs and wait for every
     worker transaction to end. Never drop helpers or the extension while a
     qualification worker is active or ambiguous.

6. **QUALIFICATION ARTIFACT CLEANUP (future stage)**
   - Delete only exact qualification job-run history if permitted.
   - Delete exact `c1310000-*` exercise/auth fixtures.
   - Drop only `phase1c_m31_concurrency` and its known objects.
   - Require fixture residue = 0, helper residue = 0, qualification jobs = 0,
     active qualification runs = 0, and invalid similarity references = 0.
   - Rerun the factual verifier and require 6/6 PASS plus the original
     similarity-data fingerprint.

7. **EXTENSION UNINSTALL (future separately authorized stage)**
   - Only after the database is quiescent and all exact artifacts are absent,
     execute `DROP EXTENSION pg_cron;` without `IF EXISTS` and without
     `CASCADE`.
   - If dependency checks prevent the drop, STOP; do not use `CASCADE`.

8. **POST-UNINSTALL**
   - Require `pg_cron` absent, `cron` schema absent, reserved helper schema
     absent, fixture residue = 0, and the installed-extension fingerprint equal
     to the pre-install baseline.
   - Require ledger fingerprint unchanged, invalid similarity references = 0,
     and the migration-31 factual verifier still 6/6 PASS with its original
     data fingerprint.

## Stop and recovery rules

- No automatic retry after an ambiguous install, cron run, or uninstall.
- On a runtime failure, first stop/unschedule exact jobs and prove workers are
  gone; then preserve evidence and clean exact artifacts.
- Never disable server settings or event triggers and never modify unrelated
  cron jobs.
- Never use `DROP ... CASCADE`, ledger repair, production SQL, CLI, or an
  application change as recovery.
- Migration 31 remains not qualified until actual C1-C4 evidence and final
  cleanup/factual verification pass.
