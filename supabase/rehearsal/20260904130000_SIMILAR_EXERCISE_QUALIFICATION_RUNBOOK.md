# Migration 31 disposable qualification runbook

Status: **prepared, not executed**. Never run this workflow on production.

## Frozen order

1. Confirm the approved disposable target out of band and freeze all hashes
   listed in the migration-31 authoring attestation.
2. Run `hosted_candidate_31_preapply_checkpoints.sql` read-only. Require 3/3
   PASS and save its `data_fingerprint`.
3. Apply only `hosted_apply_31_similar_exercise_candidate.sql`. It is atomic,
   embeds only migration 31, and does not touch the ledger.
4. Run `20260904130000_similar_exercise_postapply.sql` read-only. Require 6/6
   PASS and require checkpoint 04 `data_fingerprint` to equal step 2.
5. Run `rls_similar_exercise_integrity.test.sql`. Require plan 44, 44/44 PASS,
   zero `not ok`, and empty diagnostics. The suite ends in `ROLLBACK`.
6. Run the residue query below and require zero.
7. Execute the mandatory two-session concurrency matrix below using only
   dedicated `c1310000-*` fixtures on the disposable. Save both sessions'
   complete outputs and clean up every committed fixture.
8. Rerun the factual post-apply verifier and require 6/6 PASS plus the original
   data fingerprint after concurrency cleanup.

Any hash drift, failed checkpoint/assertion, unexpected SQLSTATE, residue,
timeout without the expected lock explanation, or fingerprint mismatch is
`STOP / NOT QUALIFIED`. Do not edit the candidate to force a PASS during a run.

## Fixture residue check

```sql
SELECT count(*)::bigint AS fixture_residue
FROM public.exercise_library
WHERE id::text LIKE 'c1310000-%';
```

Expected: `fixture_residue = 0`. Auth fixture IDs use the same prefix and must
also be checked in `auth.users` after any committed concurrency setup.

## Two-session concurrency matrix

Use a short, explicit `lock_timeout` only to prove that a statement is waiting;
after a timeout, `ROLLBACK` that transaction before retrying. Record backend
PID, timestamps, SQLSTATE, and final aggregate state without exposing unrelated
rows. These are qualification fixtures only; do not reuse production UUIDs.

### C1 — reference assignment first, target reclassification second

- Session A begins, updates an owned custom source from NULL to canonical target
  A, and remains open. It now holds the source row and target `FOR SHARE` locks.
- Session B begins and attempts to change target A to a custom/trainer-owned
  classification. It must block or time out; it must not commit.
- Commit A. Retry B in a fresh transaction. It must fail with `23514` and the
  generic message. Verify the target remains canonical and the reference valid.

### C2 — target reclassification first, reference assignment second

- Session B begins and reclassifies an unreferenced canonical target B but
  remains open.
- Session A attempts to assign B and must block or time out.
- Commit B only for this disposable fixture. Retry A in a fresh transaction; it
  must fail with generic `23514`. Restore/delete B during cleanup and prove no
  invalid reference committed.

### C3 — reference assignment first, target deletion second

- Session A begins, assigns canonical target C, and remains open.
- Session B attempts to delete C. It must block or may be selected as a `40P01`
  victim if an existing-source update creates lock inversion.
- Commit A. Retry deletion in a fresh transaction. It must succeed and the FK
  must set the source `similar_exercise_id` to NULL.

### C4 — target deletion first, reference assignment second

- Session B begins, deletes an unreferenced canonical target D, and remains open.
- Session A attempts to assign D and must block or time out.
- Commit B. Retry A in a fresh transaction. It must fail with generic `23514`.
  Verify no dangling reference exists.

## Deadlock and retry acceptance

`40P01` is acceptable only in the documented C3 lock inversion and only if the
aborted transaction is retried and the final state is valid. A deadlock is not
itself a qualification PASS: evidence must show the survivor/retry outcome,
zero invalid relationships, zero fixture residue, and the unchanged factual
post-apply fingerprint after cleanup.

## Qualification evidence required

Save exact target identity, all frozen hashes, pre/post verifier result sets,
full TAP output and compact counts, both-session concurrency transcripts,
residue counts, and final 6/6 verifier output. Do not claim qualification from
the last TAP line alone.
