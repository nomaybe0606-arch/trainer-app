# Phase 1C migration 31 candidate authoring

Status: **AUTHORING COMPLETE; NOT YET QUALIFIED OR APPLIED**  
Version: `20260904130000`  
Scope: `public.exercise_library.similar_exercise_id`

## Stage boundaries

- **AUTHORING:** complete locally. Candidate, atomic disposable bundle,
  prerequisite checkpoints, runtime tests, post-apply verifier, and
  qualification runbook exist and pass static checks.
- **QUALIFICATION:** not started. No disposable SQL has been run for migration
  31 and no runtime/concurrency result is claimed.
- **PRODUCTION:** not authorized. Authoring readiness is not production
  preflight, cutover approval, or apply approval.

The already completed production read-only audit returned 8/8 PASS against
`hcmkxgdavtxeeekvucis`; its SQL SHA-256 was
`7b7f6aa17f7bb234d1d1691010b447dec17215ed230a40c83fe817329940a507`.
That evidence authorized candidate authoring only and is not rerun here.

## Frozen files

| Purpose | File | SHA-256 |
| --- | --- | --- |
| Migration 31 candidate | `supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql` | `ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e` |
| Runtime pgTAP suite | `supabase/tests/database/rls_similar_exercise_integrity.test.sql` | `48a199afb720f173ecabcdfd09b684fd5749d5d18cb9a49a75ba4222a0b9c615` |
| Generated atomic bundle | `supabase/rehearsal/hosted_apply_31_similar_exercise_candidate.sql` | `31f559334fe87814a715e53e8a046592d302e6ff6cb30a2f054e4e5e2a9b852b` |
| Preapply checkpoints | `supabase/rehearsal/hosted_candidate_31_preapply_checkpoints.sql` | `dabae3eb6ae73c4115694a5220c92be963817d25744b08cfc53bf5a0e903a927` |
| Factual post-apply verifier | `supabase/preflight/20260904130000_similar_exercise_postapply.sql` | `73edb924d9625628873fe8f78079df3729b0d63a8a575b8896fec7ef057b96e1` |

The bundle is generated from the normalized candidate and embeds it exactly
once between `BEGIN` and `COMMIT`. It contains no migration 1–30 SQL and no
migration-ledger DML. Regenerate or verify it only with
`scripts/generate-phase1c-similar-exercise-rehearsal-bundle.mjs`.

## Exact candidate semantics

`similar_exercise_id IS NULL` is allowed for canonical and custom sources. For
a non-NULL value, all of the following must be true:

1. the source has non-NULL `trainer_id` and `is_custom = true`;
2. the target UUID differs from the source UUID;
3. the target exists;
4. the target has `trainer_id IS NULL` and `is_custom = false`.

Target `is_archived` is intentionally absent from the predicate, so archived
canonical targets remain valid. Canonical sources, own custom targets, foreign
custom targets, missing targets, self-links, and source reclassification while
retaining a non-NULL link are rejected. A referenced canonical target cannot be
reclassified to trainer-owned/custom or otherwise noncanonical state.

Every domain rejection raises SQLSTATE `23514` with exactly:

`Similar exercise relationship violates canonical target integrity`

No target identifier, existence, ownership, or archive state is disclosed.

## Function and trigger shape

The candidate creates exactly one trigger-only function:

- `public.validate_exercise_similarity_target()`;
- `LANGUAGE plpgsql`, `RETURNS trigger`, `SECURITY DEFINER`;
- fixed `search_path=pg_catalog`;
- all table references fully qualified;
- no data modification and no user-callable business API.

It creates exactly one immediate row trigger:

- `validate_exercise_similarity_target`;
- `BEFORE INSERT OR UPDATE OF id, trainer_id, is_custom,
  similar_exercise_id`;
- it covers outgoing INSERT/reference/source-classification transitions and
  incoming target reclassification in the same function;
- unrelated UPDATEs do not fire it.

The existing `set_exercise_library_updated_at` trigger remains unchanged.

## Security and ownership assumptions

`SECURITY DEFINER` is required so canonical-target validation is independent of
the caller's RLS visibility and also applies to RLS-bypassing writes. The
candidate refuses installation unless its executing/owning role is the table
owner, superuser, or has `BYPASSRLS`. The resulting function owner must retain
that capability. Changing function ownership later without re-verification is
catalog drift and a STOP condition.

Direct EXECUTE is revoked from `PUBLIC`, `anon`, and `authenticated`. PostgreSQL
trigger execution does not require those callers to have direct EXECUTE on the
trigger function, so ordinary row writes still invoke it through the trigger.
The post-apply verifier checks owner capability, `SECURITY DEFINER`, fixed
search path, ACLs, and function/trigger fingerprints.

## Locking and concurrency design

The migration takes one short `SHARE ROW EXCLUSIVE` table lock to make its
catalog/data preflight and trigger installation atomic. Runtime validation does
not take a table lock.

For an outgoing non-NULL link, the writer already holds its source-row lock and
the validator obtains `FOR SHARE` on the qualifying canonical target through
the transaction end. Target deletion, key change, or classification change
therefore waits. For target reclassification, PostgreSQL has already locked the
target row before the `BEFORE` trigger checks for referencing sources.

Consequences for both race orders:

- reference first: delete/reclassification waits; delete later performs FK
  `SET NULL`, while reclassification is rejected if the reference commits;
- delete/reclassification first: reference validation waits, then rechecks the
  current tuple; it rejects a missing/noncanonical target with `23514`;
- no ordering can commit a non-NULL reference to a missing/noncanonical target.

An UPDATE of an existing source and a concurrent target DELETE can form the
standard source-row/target-row lock inversion (`source -> target` versus
`target -> FK source`). PostgreSQL may resolve that contention with `40P01`.
This is fail-safe—one transaction aborts and no invalid state commits—but the
caller must retry the aborted transaction. The disposable concurrency gate
must exercise both orderings and record blocking, retry, final relationship
state, and absence of residue. Custom-to-custom cycles cannot create a wider
lock graph because every custom target is rejected.

## Preserved behavior and exclusions

The candidate performs no application-data rewrite and does not change:

- migration 29 or migration 30;
- RLS policies;
- the nullable UUID column shape;
- the validated, immediate self-FK (`ON DELETE SET NULL`, `ON UPDATE NO
  ACTION`);
- the existing partial similarity index;
- `similarity_profile` or archive behavior;
- application code or migration ledger.

The FK `SET NULL` action updates the referencing column to NULL; the validator
explicitly permits NULL, so canonical target deletion remains compatible.

## Qualification gates

The runtime suite declares **44 assertions** and rolls back all fixtures. It
covers positive canonical/archived/NULL behavior, all required invalid target
classes, self-link, source and target reclassification, privileged invalid
writes, RLS owner/foreign/anonymous behavior, FK delete action, function
security, trigger shape, index and column state, migration-29/WTE regression,
and migration-30 policy/FK/reference regression.

The factual post-apply verifier is ledger-independent and emits six checkpoints:

1. schema/FK/RLS/index unchanged;
2. validator function security;
3. validator and existing trigger shape;
4. similarity data invariant and fingerprint;
5. migration-29 regression;
6. migration-30 regression.

Preapply and post-apply data fingerprints must match. The pgTAP transaction
must be followed by the runbook's fixture-residue query, which must return zero.
The four two-session race scenarios in the runbook are mandatory; static and
single-session pgTAP success alone cannot qualify concurrency behavior.

## Authoring verdict

**READY FOR DISPOSABLE QUALIFICATION.**

Migration 31 candidate has been authored but has NOT been applied anywhere.
