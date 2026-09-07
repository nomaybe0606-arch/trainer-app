# Phase 1C — Cross-Reference Integrity Hardening Audit and Design

Date: 2026-09-03  
Status: design complete; no Phase 1C migration exists yet  
Production access during this audit: none

## Scope and safety boundary

This is a read-only source and evidence audit for the five references left after
Phase 1B:

1. `workout_exercises.exercise_id`
2. `workout_exercises.original_exercise_id`
3. `workouts.template_id`
4. `trainer_hidden_exercises.exercise_id`
5. `exercise_library.similar_exercise_id`

Migration `20260813120000_harden_global_content_rls.sql` is immutable and is not
part of this design. No database connection, Supabase CLI command, SQL execution,
application change, migration change, or migration 30 creation was performed.

## Sources reviewed

- Schema and FK definitions:
  `supabase/migrations/20260526000000_initial_schema.sql`,
  `supabase/migrations/20260716120000_add_trainer_hidden_exercises.sql`, and
  `supabase/migrations/20260809170000_add_custom_exercise_similarity.sql`.
- Current policy lineage:
  `supabase/migrations/20260704120000_enable_supabase_auth_rls.sql` and immutable
  migration 29.
- Relevant functions and triggers: the generic `public.set_updated_at()` triggers
  and `supabase/migrations/20260706120000_delete_trainer_account_rpc.sql`.
- Direct PostgREST write paths: `src/lib/workoutService.ts`,
  `src/lib/templateService.ts`, `src/lib/hooks.ts`,
  `src/components/WorkoutBuilder.tsx`, and `src/components/ProgressionView.tsx`.
- Historical matching: `src/lib/exerciseHistoryMatching.ts` and
  `src/lib/exerciseHistoryService.ts`.
- Prior design record: `supabase/attestation/PHASE_1B_CROSS_REFERENCE_AUDIT.md`.
- Available evidence: `supabase/attestation/evidence/production_20260903/` and
  `supabase/attestation/evidence/hosted_disposable_20260822/`.

There is one relevant RPC: `public.delete_trainer_account()`. It deletes the
trainer's workout history before deleting that trainer's exercises, so the
`workout_exercises.exercise_id ON DELETE RESTRICT` FK does not block account
deletion. No other RPC or database function was found writing the five target
columns. Normal application writes use Supabase/PostgREST directly.

## Shared trust model

FKs prove existence, not tenant ownership or canonical state. A client can bypass
UI filtering and send a known UUID directly to PostgREST. The permitted exercise
target set for workout and hidden rows is:

- the trainer's own canonical custom exercise:
  `exercise.trainer_id = source trainer AND exercise.is_custom = true`; or
- a canonical system exercise:
  `exercise.trainer_id IS NULL AND exercise.is_custom = false`.

The permitted template target set is:

- the trainer's own canonical private template; or
- a canonical database-owned global template.

`NULL` is valid only where the existing column is nullable. RLS must validate both
INSERT and the resulting row after UPDATE. Source ownership remains mandatory.
Anonymous callers have no applicable policies and must remain denied.

## Finding 1 — `workout_exercises.exercise_id`

**Severity/classification:** Critical; real vulnerability.

### Current controls and paths

- `uuid NOT NULL REFERENCES exercise_library(id) ON DELETE RESTRICT`.
- `Workout exercises follow workout ownership` is a permissive `FOR ALL` policy.
  Its `USING` and `WITH CHECK` validate only that `workout_id` belongs to the
  authenticated trainer. It does not validate `exercise_id`.
- `set_workout_exercises_updated_at` changes only `updated_at`.
- Inserts occur in workout creation, template materialization, add-exercise, and
  split-substitution flows. Updates occur in the replacement flow. The UI normally
  supplies an exercise from an RLS-filtered library, but this is not an API
  security boundary.

### Attack/data-integrity scenario

Trainer A can insert or update a child of A's workout with the UUID of trainer B's
custom exercise. The FK accepts it. This creates cross-tenant semantic corruption,
can expose existence through success/error behavior, and lets B's later hard
delete be blocked by A's `ON DELETE RESTRICT` reference. A nonexistent UUID is
already rejected by the FK, assuming the live FK is present and validated.

### Required protection

Replace the broad policy with command-specific policies. INSERT and UPDATE
`WITH CHECK` must validate both the owned workout parent and the allowed exercise
target. UPDATE `USING` must retain owned-parent validation. SELECT and DELETE need
owned-parent `USING`. Keep the FK, NOT NULL, and `ON DELETE RESTRICT` unchanged.
No trigger is justified.

Archived own custom exercises should remain valid references. Archiving is the
application's normal delete behavior and preserves history; `is_archived` is a UI
selection state, not a tenant-integrity property. The application may continue to
exclude archived exercises from new normal selections.

**Compatibility risk:** medium. Valid own/system references continue to work. Any
existing foreign or noncanonical reference will make the migration preflight stop;
there must be no automatic cleanup.

## Finding 2 — `workout_exercises.original_exercise_id`

**Severity/classification:** High; real vulnerability and historical-integrity
risk.

### Current controls and paths

- Nullable self-domain FK:
  `REFERENCES exercise_library(id) ON DELETE SET NULL`.
- The workout-exercise policy never validates the target.
- `replaceWorkoutExercise()` preserves the first original ID across subsequent
  replacements. `replaceRemainingWorkoutExerciseSets()` creates a replacement row
  with the old `exercise_id` as `original_exercise_id`, moves only remaining sets,
  and leaves completed sets on the original row.
- History matching treats current `exercise_id` and `original_exercise_id` as
  lineage identifiers, with a legacy name fallback.

### Attack/data-integrity scenario

Trainer A can set a foreign custom UUID as historical lineage on A's row. That can
poison progress/history matching, act as a UUID-existence oracle, and cause B's
later exercise deletion to mutate A's row through `ON DELETE SET NULL`. `NULL` is
legitimate for a row that was never substituted and after a referenced exercise is
hard-deleted.

### Required protection

In the same workout-exercise INSERT/UPDATE `WITH CHECK`, require
`original_exercise_id IS NULL` or the same allowed exercise target predicate as
`exercise_id`. Allow archived own custom targets for historical continuity. Keep
the nullable FK and `ON DELETE SET NULL` unchanged. No trigger is justified.

Do not add an `is_substitution`/`original_exercise_id` CHECK in migration 30. The
meaning of legacy and multi-stage substitutions must first be proven against live
data. Such a CHECK is defense-in-depth, not required to close the cross-tenant bug.

**Compatibility risk:** medium-to-high because this field is history-bearing.
Target validation itself is safe for canonical rows; data rewrites, new deletion
semantics, or completed-workout immutability are explicitly out of scope.

## Finding 3 — `workouts.template_id`

**Severity/classification:** High; real vulnerability. Same-client template
binding is a separate defense-in-depth/product-integrity question.

### Current controls and paths

- Nullable FK to `workout_templates(id) ON DELETE SET NULL`.
- `Workouts are owned by trainer` checks the workout trainer and an owned client,
  but does not check `template_id`.
- `saveWorkoutPlan()` inserts and updates the supplied template ID.
  `rescheduleWorkout()` can copy `source.template_id` to an owned merge target.
  Other paths intentionally create a workout with NULL or detach a template by
  setting NULL.
- The UI shows global templates, trainer templates, and client templates filtered
  to the active client. Deleting a template intentionally leaves already-created
  workouts intact by setting `template_id` to NULL.

### Attack/data-integrity scenario

Trainer A can create or update A's workout with trainer B's private template UUID.
The FK accepts it. This is cross-tenant provenance corruption, a UUID oracle, and
allows B's delete to change A's row through `ON DELETE SET NULL`. Missing UUIDs are
already rejected by the FK. NULL is a supported application state.

### Required protection

Workout INSERT/UPDATE `WITH CHECK` must require NULL, an own canonical private
template, or a canonical global template, in addition to existing trainer/client
ownership. SELECT/DELETE and UPDATE `USING` remain owner-scoped. Keep the FK and
`ON DELETE SET NULL`; no trigger is justified.

Whether a non-NULL client-scoped template must additionally have
`template.client_id = workout.client_id` needs an explicit product decision. The
UI enforces this when listing client templates, while trainer-wide templates have
NULL `client_id`. This stronger rule should not be silently introduced with the
tenant fix.

**Compatibility risk:** medium for tenant/canonical validation; potentially high
if same-client binding is added without a live-data preflight.

## Finding 4 — `trainer_hidden_exercises.exercise_id`

**Severity/classification:** Medium; real vulnerability.

### Current controls and paths

- Composite PK `(trainer_id, exercise_id)`.
- Non-null FK to `exercise_library(id) ON DELETE CASCADE`.
- The permissive `FOR ALL` policy checks only `trainer_id = auth.uid()` in both
  clauses.
- `useExercises()` hides via an upsert and unhides via DELETE. Archiving an own
  custom exercise first deletes its hidden row. There is no relevant trigger.

### Attack/data-integrity scenario

Trainer A can hide B's private custom UUID. Although the row is not normally
rendered, this provides a UUID oracle and creates cross-tenant state that B's hard
delete later removes via CASCADE. Missing UUIDs are rejected by the FK.

### Required protection

Use command-specific policies. INSERT and UPDATE `WITH CHECK` must validate
`trainer_id = auth.uid()` and an own custom or canonical system target; SELECT and
DELETE use trainer ownership. Keep UPDATE permission because PostgREST upsert on
an existing composite key may take the `ON CONFLICT DO UPDATE` path. Keep the FK,
PK, and CASCADE unchanged. No trigger is justified.

**Compatibility risk:** low. Existing upsert behavior must be covered by a runtime
test to prevent an accidental regression.

## Finding 5 — `exercise_library.similar_exercise_id`

**Severity/classification:** High; real vulnerability. Validation of the separate
`similarity_profile` JSON snapshot is additional defense-in-depth.

### Current controls and paths

- Nullable self-FK to `exercise_library(id) ON DELETE SET NULL`.
- Migration 29 restricts the source row to the caller's canonical custom exercise
  but does not validate the referenced target.
- Both custom-exercise editor paths offer only `!is_custom` exercises returned by
  the library query, so the UI expresses “canonical system analogue or NULL.” A
  direct PostgREST request can bypass the candidate list.
- The generic exercise `updated_at` trigger does not validate the reference.

### Attack/data-integrity scenario

Trainer A can write B's custom UUID, or A's other custom UUID, as the analogue.
This poisons classification/replacement matching, leaks UUID existence, and lets a
foreign delete clear A's field through SET NULL. A nonexistent UUID is rejected by
the FK. NULL is explicitly valid.

### Required protection

The intended target should be NULL or a canonical system exercise only
(`trainer_id IS NULL AND is_custom = false`). A CHECK constraint cannot contain
the required cross-row query, and a direct policy subquery against
`exercise_library` from that table's policy risks recursive RLS evaluation. This
is the one finding where a narrowly scoped validation trigger is justified.

Design it as an immediate INSERT/UPDATE validator backed by a hardened function:
fixed safe `search_path`, no public execution privilege, generic rejection text,
and no data modification. Keep the FK and SET NULL behavior. The exact choice of
BEFORE trigger versus an immediate constraint trigger must be finalized with a
concurrency and FK-order test; no deferrable behavior is currently required.

The JSON `similarity_profile` can still disagree with its target. Enforcing or
server-generating that snapshot is a separate application/domain change and
should not be bundled without a defined canonicalization rule.

**Compatibility risk:** medium-to-high until live non-NULL target classes are
known and “system-only” semantics is explicitly accepted.

## Historical workout preservation

The current model stores workout performance under `workout_exercise_sets`, tied
to `workout_exercises`. During a partial replacement, completed sets stay on the
old row and future sets move to a new row. Current and original exercise IDs are
then used to reconnect history. Normal UI “deletion” of a custom exercise is an
archive update, so the library row and both historical references survive.

Therefore Phase 1C must:

- keep `exercise_id NOT NULL ... ON DELETE RESTRICT`;
- keep `original_exercise_id ... ON DELETE SET NULL`;
- allow archived own custom rows as valid historical targets;
- avoid rewriting existing workout rows or denormalizing names in this package;
- avoid making completed workouts immutable in this package; and
- test active, completed, substituted, and split-set records independently.

A future immutable exercise snapshot could make history independent of library
rows, but that is a larger data-model migration and is not needed for the present
tenant-integrity fix.

## What the available evidence does and does not prove

The production ledger-recovery snapshots record 328 exercise rows, 38 templates,
118 workouts, 546 workout exercises, 1 hidden-exercise row, and stable full-table
fingerprints across that metadata repair. They do not expose or classify the five
references. Migration 29 was designed to make no application-data changes, but
this audit does not infer current production semantic counts from that fact.

The disposable qualification database has no representative workout/history
population. Existing attestation SQL contains orphan checks, but no captured
evidence artifact proves zero foreign/noncanonical references for these five
relationships. Consequently current production validity is **unknown**, not zero.
A future separately authorized read-only preflight is mandatory before any DDL.

## Dependency and delivery order

The fixes depend on migration 29's canonical exercise/template states and policies.
The safe implementation order is:

1. Verify ledger baseline and exact live table/FK/policy/function/trigger state.
2. Classify all existing references using each source row's trainer, not the
   preflight session user.
3. Stop on any invalid row; do not repair data automatically.
4. Replace workout policies, validating `template_id`.
5. Replace workout-exercise policies, validating current and original exercise.
6. Replace hidden-exercise policies, preserving upsert UPDATE behavior.
7. In a separately reviewed unit, add system-only similarity validation.
8. Run catalog, data-invariant, and authenticated/anonymous runtime assertions.

Within a migration, acquire locks in one documented order (referenced parents
before children) and run preflight and DDL in the same transaction.

## Recommended migration packaging

All five can technically be changed in one transaction, but they should **not** be
combined into one migration yet. Four references share a declarative RLS solution;
the similarity self-reference introduces a privileged validation function/trigger,
different failure modes, and an unresolved domain gate.

Recommended scope for future migration 30:

- command-specific policies for `workouts`, including canonical/owned
  `template_id` validation;
- command-specific policies for `workout_exercises`, including both exercise
  reference checks;
- command-specific policies for `trainer_hidden_exercises`, including target
  validation and upsert-compatible UPDATE;
- exact preflight assertions, locks, catalog assertions, and no data mutation.

Recommended deferral to a separately qualified migration 31:

- the hardened validator function/trigger for
  `exercise_library.similar_exercise_id`;
- any enforced relationship between `similarity_profile` and its target.

If product semantics for similarity are explicitly approved and the trigger passes
its own disposable qualification before migration 30 is frozen, it is possible to
include it atomically. Splitting remains preferable for reviewability and recovery.

## Mandatory migration-30 preflight

The read-only preflight must report totals, NULLs, valid classes, invalid classes,
and bounded private samples for:

- current and original exercise targets, joined through the workout to compare
  target ownership with `workout.trainer_id`;
- template targets compared with `workout.trainer_id`, with client-template
  mismatches reported separately;
- hidden targets compared with `trainer_hidden_exercises.trainer_id`;
- similarity targets classified as system, own custom, foreign custom,
  noncanonical, missing, and NULL;
- orphan targets separately, even though validated FKs should make them zero;
- completed versus non-completed workout references;
- references to archived own custom exercises;
- `is_substitution`/original-ID combinations, informational only.

It must also assert exact expected ledger baseline, column types/nullability,
validated FKs and delete actions, RLS enabled state, existing policy inventory and
roles, required indexes, `auth.uid()`, relevant update triggers, and the exact
`delete_trainer_account()` dependency/order. Any mismatch is NO-GO.

## Runtime/TAP qualification

Use disposable users A and B plus canonical system, canonical custom, and
deliberately noncanonical fixtures inside rollback-isolated tests. Assert:

- positive INSERT/UPDATE for own custom and system exercise targets;
- negative INSERT/UPDATE for foreign custom, noncanonical, and missing targets;
- NULL and non-NULL cases for both nullable columns;
- workout template NULL/own-private/global positives and foreign/pseudo-global
  negatives; same-client behavior according to the product decision;
- workout-exercise attempts through a foreign parent and attempts to change the
  parent on UPDATE;
- current/original replacement lineage, completed rows, and split completed/future
  sets remain readable and unchanged;
- hidden exercise insert, repeated upsert, update path, and delete; foreign targets
  denied;
- anonymous INSERT/UPDATE/DELETE denied on all source tables;
- exact policy names/counts/commands/roles and absence of superseded permissive
  policies;
- similarity NULL/system positives and own-custom/foreign-custom/noncanonical
  negatives if that unit is included; and
- migration failure rolls back every policy/function/trigger change.

## Rollback and recovery strategy

The migration must be atomic and contain no cleanup UPDATE/DELETE. Preflight
failure or any DDL/test assertion failure rolls back the entire transaction. After
commit, verification compares catalog fingerprints and data fingerprints, allowing
only the planned policy (and, if separately approved, validator) changes.

Operational rollback should be a new forward migration restoring the exact prior
policies; never edit or reapply migration 29, rewrite migration 30, or repair the
ledger to conceal a failed rollout. Restoring old policies reopens the documented
security gap and therefore requires an incident decision. Invalid legacy rows need
private case-by-case remediation before rollout, not an automatic migration repair.

## Decision gates before implementation is frozen

1. Confirm system-only semantics for `similar_exercise_id`.
2. Decide whether a client-scoped template must match `workout.client_id`.
3. Confirm archived own custom exercises remain valid as new API targets, or define
   a history-safe distinction between new and historical links.
4. Capture authorized production preflight classifications for all five references.
5. Confirm exact live FK validation/delete actions and pre-migration policy
   fingerprints.
6. Decide whether similarity validation ships separately as migration 31
   (recommended).

## Final disposition

| Reference | Severity | Classification | Proposed protection | Behavior risk |
|---|---|---|---|---|
| `workout_exercises.exercise_id` | Critical | Real vulnerability | FK + RLS INSERT/UPDATE target check | Medium |
| `workout_exercises.original_exercise_id` | High | Real vulnerability | Nullable FK + same RLS target check | Medium-high; history-bearing |
| `workouts.template_id` | High | Real vulnerability | Nullable FK + RLS canonical/owned target check | Medium; higher if same-client rule added |
| `trainer_hidden_exercises.exercise_id` | Medium | Real vulnerability | FK + upsert-safe command-specific RLS | Low |
| `exercise_library.similar_exercise_id` | High | Real vulnerability | FK + hardened cross-row validator trigger | Medium-high pending semantics/data |

**GO for development of a narrowly scoped migration 30**, limited to the four
declarative RLS reference checks described above. This is not GO for production
deployment. Similarity validation should remain a separate migration 31 unless its
semantics, data preflight, privileged-function design, and runtime qualification
are approved before migration 30 is frozen.
