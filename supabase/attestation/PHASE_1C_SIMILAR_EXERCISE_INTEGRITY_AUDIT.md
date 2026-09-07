# Phase 1C remaining scope: `similar_exercise_id` integrity audit and design

Status: **READ-ONLY LOCAL AUDIT COMPLETE — MIGRATION 31 NOT CREATED**

Audit date: `2026-09-04`

Target relation: `public.exercise_library.similar_exercise_id -> public.exercise_library.id`

Production access: **none**

## Executive conclusion

`similar_exercise_id` is an optional classification link stored on a trainer's
custom exercise. The product UI lets the trainer select an active standard
exercise as the closest analogue and stores a versioned metadata snapshot next
to the UUID. The current database guarantees only that a non-NULL UUID exists;
it does not guarantee that the target is a canonical system exercise.

An authenticated trainer can therefore write the UUID of another trainer's
custom exercise, their own custom exercise, or the source row itself by calling
PostgREST directly. The validated self-FK distinguishes an existing invisible
UUID from a missing UUID and can later propagate cross-tenant delete/update
effects. This is a real **High** integrity vulnerability.

The minimal recommended hardening is an immediate, row-level validator trigger
implemented by a narrowly scoped `SECURITY DEFINER` trigger function. It should
permit only:

- a trainer-owned custom source with a NULL link; or
- a trainer-owned custom source linked to a canonical system target defined as
  `target.trainer_id IS NULL AND target.is_custom = false`.

The existing nullable self-FK, `ON DELETE SET NULL`, default `ON UPDATE NO
ACTION`, RLS policies, and application behavior should remain unchanged.

This document is a design only. It does not authorize or contain migration 31.

## 1. Current schema and catalog model

### Column and FK

Canonical source migration:
`supabase/migrations/20260809170000_add_custom_exercise_similarity.sql`.

| Property | Current model |
| --- | --- |
| Source table | `public.exercise_library` |
| Column | `similar_exercise_id` |
| Type | `uuid` |
| Nullability | Nullable |
| Target | `public.exercise_library(id)` |
| FK validation | Validated, immediate self-FK |
| `ON DELETE` | `SET NULL` |
| `ON UPDATE` | `NO ACTION` (default in the defining DDL) |
| Deferrability | Not declared; therefore non-deferrable and initially immediate |
| Companion data | Nullable `similarity_profile jsonb` snapshot |

The column comment calls the target an optional **standard exercise** selected
as the closest analogue. The companion comment says the snapshot intentionally
keeps replacement matching stable if the selected source analogue is later
renamed or removed.

No later canonical migration changes the column or FK. Migration 29 changes
the RLS policies governing writes to the source row. Migration 30 explicitly
keeps this relation out of scope. Generated/manual rehearsal bundles repeat the
canonical migration text but are not independent schema history.

### Indexes

- The target PK index on `exercise_library(id)` supports FK target lookup.
- `exercise_library_similar_exercise_idx` is a non-unique partial B-tree index
  on `(trainer_id, similar_exercise_id)` where `is_custom = true AND
  similar_exercise_id IS NOT NULL`.
- The partial composite index supports trainer-scoped similarity queries. Since
  `similar_exercise_id` is its second key, it is not an ideal general lookup
  index for all rows affected by deletion of one target. No application query
  currently searches by the target UUID, and the historically attested table
  size is small. A separate target-first index is a performance option, not a
  prerequisite for integrity hardening.

### RLS and policies after migration 29

RLS is enabled on `exercise_library`. The current expected policy matrix is:

1. `Authenticated users read own custom and system exercises` — SELECT permits
   own canonical custom rows or canonical database-owned system rows.
2. `Trainers create own custom exercises` — INSERT requires
   `trainer_id = auth.uid()` and `is_custom = true`.
3. `Trainers update own custom exercises` — UPDATE `USING` and `WITH CHECK`
   require the same source-row ownership/classification.
4. `Trainers delete own custom exercises` — DELETE permits only the trainer's
   canonical custom rows.

These policies correctly protect the row being written, but their checks do
not inspect `similar_exercise_id`. Anonymous users have no applicable write
policy. An authenticated trainer can exploit the target-validation gap only
through a custom source row they own; they cannot mutate a canonical system
source through the normal RLS path.

### Functions and triggers

The only expected non-internal trigger on `exercise_library` is
`set_exercise_library_updated_at`, a generic `BEFORE UPDATE` trigger invoking
`public.set_updated_at()`. It changes only `updated_at` and does not validate
the similarity link.

No RPC, database function, trigger, CHECK constraint, or generated column in
the canonical migrations validates `similar_exercise_id` or
`similarity_profile`.

### Historical migration lineage

| Version | Relevance |
| --- | --- |
| `20260526000000` | Creates `exercise_library`, its PK, base indexes, and updated-at trigger |
| `20260704120000` | Establishes authenticated exercise-library RLS lineage |
| `20260713120000` | Adds `is_archived` and the active-pool index |
| `20260809170000` | Adds `similar_exercise_id`, self-FK, `similarity_profile`, comments, and partial index |
| `20260813120000` (migration 29) | Replaces exercise-library policies with the current canonical source-row policy matrix |
| `20260904120000` (migration 30) | Explicitly leaves similarity objects unchanged |

Repository-wide migration search found no other canonical migration that
alters this field.

## 2. Application and tooling usage

### Reads

`useExercises()` in `src/lib/hooks.ts` loads `exercise_library` with `select('*')`,
limited to the trainer's rows or `is_custom = false`, filtered to
`is_archived = false`. Migration 29's RLS further limits the apparent system
pool to canonical database-owned rows.

`WorkoutBuilder.tsx` reads an existing custom exercise's
`similar_exercise_id` and `similarity_profile` into the edit form.
`SimilarExerciseField.tsx` displays the selected target name when the target is
in the current active list and falls back to
`similarity_profile.sourceExerciseName` when it is not.

The replacement scoring implementation in `src/lib/exerciseSimilarity.ts`
does not dereference `similar_exercise_id`. For a custom exercise it uses a
structurally valid `similarity_profile` snapshot to classify movement metadata;
the UUID primarily records provenance and supports form display/selection.

### Inserts and updates

There are exactly two application write paths:

1. `src/components/WorkoutBuilder.tsx`
   - creates custom exercises;
   - edits an owned custom exercise with an `id` and `trainer_id` filter;
   - writes both `similar_exercise_id` and the derived snapshot.
2. `src/components/ProgressionView.tsx`
   - creates a custom exercise while editing a workout;
   - writes both fields.

Both paths construct candidates as `exercises.filter(!exercise.is_custom)`.
The source `exercises` collection is already active-only. Under the canonical
migration-29 invariant, the UI therefore offers only active canonical system
targets. NULL is explicitly supported and is the initial/reset value.

The UI derives `similarity_profile` from the selected exercise at selection
time. It does not provide a custom-target, self-target, missing-target, or
system-source write flow.

### RPC, API, seeds, and imports

- Writes use direct Supabase/PostgREST table operations; no RPC wraps or
  validates them.
- Direct API callers can bypass the UI candidate list and supply any UUID and
  JSON payload permitted by the source-row RLS policy.
- Standard exercise seed migrations omit both similarity fields, leaving them
  NULL.
- `scripts/check-exercise-similarity.mjs` creates only in-memory fixtures to
  test scoring behavior; it performs no database write.
- No repository import/seed path assigns a non-NULL similarity link to a
  canonical system exercise.

## 3. Intended ownership and behavior matrix

The intended rule is derived from the column comment, the two independent UI
implementations, the active standard-exercise picker, the current canonical
exercise model, and the existing scoring tests. It is not inferred merely from
tenant visibility.

| Case | Recommended behavior | Reason |
| --- | --- | --- |
| A. canonical/system source -> canonical/system target | **DENY** | Canonical rows are database-owned source definitions and currently carry no per-trainer analogue metadata |
| B. canonical/system source -> trainer custom target | **DENY** | Reverses ownership and would contaminate shared content with tenant state |
| C. trainer custom source -> canonical/system target | **ALLOW** | Exact UI and column-comment semantics |
| D. trainer custom source -> own custom target | **DENY** | UI calls for a standard analogue; custom chains make classification provenance unstable |
| E. trainer custom source -> foreign custom target | **DENY** | Cross-tenant injection and referential side effects |
| F. non-NULL link to missing target | **DENY** | Existing FK already rejects it; validator should fail generically before target details leak |
| G. self-reference | **DENY** | A custom row is not a canonical target; explicit rejection makes the rule and error deterministic |
| H1. archived custom target | **DENY** | It remains a custom target regardless of ownership/archive state |
| H2. archived canonical target | **ALLOW at DB invariant level** | Preserves existing provenance if a canonical analogue is later archived; UI still excludes it from new selection |
| I. NULL on trainer custom source | **ALLOW** | Field is intentionally optional |
| I2. NULL on canonical/system source | **ALLOW** | This is the expected shared-library state |

Allowing an already referenced archived canonical target is deliberate. The
snapshot and `ON DELETE SET NULL` comments explicitly anticipate analogue
lifecycle changes, and rejecting it on every later edit of the custom source
could break otherwise unrelated edits. New UI selection remains active-only.

`similarity_profile` consistency is not implied by this matrix. The JSON is a
client-generated immutable snapshot, and the current application deliberately
continues using it after target rename/removal. Server generation or semantic
comparison of that JSON needs a separate product canonicalization contract.

## 4. Threat and integrity findings

| Finding | Severity | Classification | Concrete impact |
| --- | --- | --- | --- |
| Target authorization is absent | **High** | Real vulnerability | An authenticated trainer can attach any existing custom UUID to an owned source row through direct PostgREST INSERT/UPDATE |
| Cross-tenant referential side effects | **High** | Real vulnerability | Deleting the foreign custom target clears the attacker's link through `SET NULL`; changing its key can be blocked by `NO ACTION` while the hostile reference exists |
| Invisible UUID existence oracle | **Medium** | Real vulnerability | FK enforcement is not a target-row visibility check: existing invisible UUID and missing UUID produce observably different success/error outcomes |
| Classification/provenance poisoning | **Medium** | Real integrity issue | Own-custom, foreign-custom, self, or cyclic provenance contradicts “standard analogue” semantics |
| Direct target content leakage | **Low** | Not directly exploitable from this field | RLS still hides the foreign row and the scoring code does not dereference the UUID; the existence oracle remains |
| Dangling references | Not exploitable under current FK | Existing protection | The validated self-FK rejects missing targets and `SET NULL` prevents dangling rows after delete |
| Self-reference and cycles | **Medium** | Real integrity issue | The FK permits them, but canonical-only target semantics rejects every custom-to-custom edge and therefore eliminates these graphs |
| Canonical source contamination | **Low** for authenticated callers; defense-in-depth for trusted writers | Integrity hardening | Migration 29 prevents trainer writes to system sources, but a domain validator should also reject non-NULL links on them |
| `similarity_profile` mismatch | **Medium** defense-in-depth debt | Separate scope | A trainer can already provide arbitrary structurally plausible JSON for their own classification; no cross-tenant read is required |

The earlier accepted remote baseline recorded zero aggregate reference-integrity
violations at its observation time, and its audit query classified both
similarity scope mismatches and missing targets. It does not provide current
production class counts and must not be treated as a substitute for a fresh,
separately authorized production read-only audit.

## 5. Why ordinary RLS is insufficient

Adding a target `EXISTS` subquery directly to the `exercise_library` INSERT and
UPDATE policies is not the recommended solution:

1. The policy would query the same RLS-protected table on which it is being
   evaluated, creating recursive-RLS behavior and a risk of PostgreSQL's
   infinite policy recursion error.
2. RLS covers the authenticated API path, not table-owner, service, migration,
   or other RLS-bypassing writers. The target rule is a data invariant, not
   merely source-row authorization.
3. A plain CHECK constraint cannot query another row of the same table.
4. The current FK proves only existence, not canonical target classification.
5. A composite declarative FK would require extra discriminator/sentinel
   columns or a separate canonical-target relation, materially expanding the
   schema for one optional field.

RLS should continue to determine **who may write the source row**. The trigger
should determine **whether the resulting cross-row relationship is valid**.

## 6. Recommended migration-31 candidate design

No migration is created by this audit. If separately authorized, the narrow
candidate should contain only the following elements.

### Preflight and locking

1. Lock `public.exercise_library` against concurrent writes for the duration of
   the preflight and DDL transaction.
2. Require the exact column, nullable self-FK, FK actions, RLS, four policies,
   current index, and sole expected updated-at trigger shapes.
3. Require no pre-existing function/trigger name collision with the proposed
   validator objects.
4. Abort if any existing non-NULL link violates the matrix. Never rewrite or
   clear data automatically.
5. Report only counts and bounded identifiers/hashes appropriate for private
   operational evidence.

### Validator function

Create one trigger-only function with these properties:

- `LANGUAGE plpgsql`;
- `SECURITY DEFINER` owned by the controlled migration owner;
- fixed safe `search_path` and fully qualified object references;
- `EXECUTE` revoked from `PUBLIC`, `anon`, and `authenticated`;
- no data modification;
- generic rejection text that does not reveal target existence or ownership;
- explicit `ERRCODE = '23514'` (`check_violation`) for every invalid non-NULL
  target/source combination.

For a non-NULL link, it must require:

```text
NEW.trainer_id IS NOT NULL
AND NEW.is_custom = true
AND NEW.similar_exercise_id <> NEW.id
AND target.trainer_id IS NULL
AND target.is_custom = false
```

The target lookup should lock the canonical target row strongly enough to
prevent a concurrent delete or classification change from invalidating the
decision before commit. `FOR SHARE` is the recommended starting point; its
lock interaction must be exercised in disposable qualification.

The same function should reject reclassification of a referenced canonical
target into a noncanonical row. This closes the reverse transition that an
outgoing-reference-only check would miss. Normal authenticated trainers cannot
perform that transition after migration 29, but the check preserves the domain
invariant for trusted writers too.

### Trigger

Use one immediate `BEFORE INSERT OR UPDATE OF id, trainer_id, is_custom,
similar_exercise_id` row trigger on `exercise_library`.

- NULL returns normally.
- INSERT and UPDATE receive identical target validation.
- Self-reference is explicitly rejected.
- Updating an unrelated column without listing a guarded column does not
  needlessly revalidate an unchanged historical link.
- An update that changes source classification or identity cannot bypass the
  rule.
- Target reclassification protection runs in the same trigger/function.

A deferred constraint trigger is not needed: the UI/API never creates the
canonical target and custom source in one transaction, valid targets must
already exist, and immediate failure is clearer. A `BEFORE` trigger also gives
one deterministic generic error before the FK exposes a missing/foreign
distinction.

### Preserved objects and behavior

- Keep `similar_exercise_id` nullable.
- Keep the self-FK validated and non-deferrable.
- Keep `ON DELETE SET NULL` and `ON UPDATE NO ACTION`.
- Keep all migration-29 and migration-30 policies unchanged.
- Keep the updated-at trigger.
- Keep `similarity_profile` and application logic unchanged.
- Perform no data rewrite.
- Add no target-first index unless the production audit/query-plan review shows
  a real delete-path performance need.

### Expected runtime errors

| Operation | Expected outcome |
| --- | --- |
| Valid custom -> canonical INSERT/UPDATE | Success |
| Custom -> NULL INSERT/UPDATE | Success |
| Foreign/own custom, self, or missing target | `23514` with the same generic validator message |
| Canonical source with non-NULL target | `23514` |
| Anonymous source write | Existing RLS denial, normally `42501` |
| Authenticated write to another trainer's source | Existing RLS denial or zero affected rows, depending on operation shape |
| Delete canonical target | Existing FK action sets links to NULL |
| Update referenced target key | Existing FK `NO ACTION` behavior remains |

## 7. Backward compatibility and operational risk

### Expected compatible behavior

- Both existing UI create paths continue to write canonical targets or NULL.
- The Workout Builder edit path remains valid when retaining an archived
  canonical target because archive status is intentionally not part of the DB
  predicate.
- The saved snapshot continues classifying custom exercises after target rename,
  archive, or deletion.
- Deleting a canonical target still clears the UUID while leaving the snapshot.
- Migration 29 and migration 30 policy semantics are unchanged.

### Risks requiring gates

1. Any current custom-to-custom, system-source, self, or missing relationship
   blocks migration; it must be investigated, not rewritten.
2. A stricter `is_archived = false` validator would break edits retaining an
   archived canonical target and is therefore not recommended.
3. Target row locking can add contention to concurrent custom-exercise writes;
   disposable concurrency checks are required.
4. A `SECURITY DEFINER` implementation with unsafe name resolution or callable
   privileges would create a larger security risk than it fixes.
5. Existing direct clients that intentionally write own-custom targets would
   begin receiving `23514`; repository code provides no evidence that this is a
   supported behavior.
6. The JSON snapshot can remain inconsistent with the UUID. That is explicitly
   out of the narrow integrity candidate and must be documented as residual
   defense-in-depth debt.

## 8. Required production read-only audit before authoring/applying migration 31

Do not run these checks without separate authorization. A future read-only
preflight should return one compact checkpoint result set and distinguish
ledger state from factual schema state.

### Schema/catalog gates

- exact ledger migrations 1-30; migration 31 absent;
- migration-30 and migration-29 factual regression checks PASS;
- column type/nullability/default and exact FK target;
- `convalidated`, `condeferrable`, `condeferred`, `confdeltype`, and
  `confupdtype` values;
- exact definitions/fingerprints for the current PK and similarity indexes;
- RLS enabled and not unexpectedly forced;
- exact four migration-29 policies and their expressions/roles/modes;
- exact non-internal trigger/function catalog on `exercise_library`;
- absence of proposed migration-31 validator object names.

### Data counts and classifications

At minimum capture:

- total exercise rows;
- NULL `similar_exercise_id` rows;
- non-NULL rows;
- canonical source -> canonical target;
- canonical source -> custom target;
- custom source -> canonical target;
- own-custom source -> own-custom target;
- custom source -> foreign-custom target;
- missing targets;
- noncanonical source/target combinations;
- self-references;
- archived custom targets;
- archived canonical targets;
- source rows and target rows split by archive status;
- system sources with either similarity field populated;
- non-NULL UUID with NULL/invalid-version snapshot and NULL UUID with non-NULL
  snapshot, reported informationally unless snapshot scope is separately
  approved.

Use a recursive CTE to count cycles and maximum observed path depth if any
custom-to-custom edge exists. If canonical-only validity is already satisfied,
the cycle count is necessarily zero and recursive enumeration need not expose
row content.

### Acceptance gate

GO may be true only when all invalid/missing/custom-target/system-source/self/
cycle counts are zero and catalog shapes exactly match the reviewed baseline.
Archived canonical targets are allowed but must be counted. Any unexpected row
or drift is a hard STOP; no cleanup belongs in the candidate migration.

The prior accepted baseline's zero aggregate violation result is historical
evidence only. This audit makes no assertion about present production data.

## 9. Future disposable qualification plan

Qualification must start from a disposable clone that factually contains
migrations 1-30. It must never target production.

### Static and bundle gates

- pin migration-31 SHA-256;
- prove exact prerequisite ledger/schema/policy fingerprints;
- embed only the candidate once in an atomic disposable bundle;
- prohibit migrations 1-30 replay and ledger DML;
- prove no application-data DML, FK alteration, policy alteration, or unrelated
  function/trigger changes.

### Runtime positive cases

- own custom source -> canonical active target on INSERT;
- own custom source -> canonical active target on UPDATE;
- NULL on INSERT and valid -> NULL on UPDATE;
- retain an archived canonical target during an allowed source edit;
- delete a canonical target and confirm `SET NULL` plus retained snapshot;
- current application create payload and Workout Builder edit payload;
- authenticated owner succeeds while source ownership remains enforced.

### Runtime negative cases

- own-custom target;
- foreign-custom target;
- archived own-custom and archived foreign-custom targets;
- missing UUID;
- self-reference;
- two-row and longer custom cycles;
- canonical source -> canonical target;
- canonical source -> custom target through a trusted fixture writer;
- valid -> invalid UPDATE for every invalid class;
- invalid -> valid UPDATE using a deliberately pre-trigger fixture if recovery
  behavior must be demonstrated;
- changing a referenced canonical target to custom/tenant-owned;
- anonymous INSERT/UPDATE;
- authenticated trainer updating another trainer's source.

Negative target cases must assert `23514` and the generic message without
depending on target existence. RLS cases should assert their actual `42501` or
zero-row behavior separately.

### Concurrency and regression cases

- concurrent target delete versus source INSERT/UPDATE;
- concurrent canonical target reclassification versus source write;
- migration 29: exercise/template/WTE policies and WTE references;
- migration 30: twelve-policy catalog, all four hardened links, FK actions, and
  historical workout behavior;
- existing similarity FK action/update semantics;
- updated-at trigger still fires;
- proposed function has fixed `search_path`, `SECURITY DEFINER`, intended owner,
  and no EXECUTE for `PUBLIC`, `anon`, or `authenticated`;
- exact trigger definition/count and no recursion;
- all test fixtures roll back and residue count is zero;
- before/after application row fingerprints are identical.

## 10. Candidate scope and explicit exclusions

### Exact recommended future migration-31 scope

Subject to a separately authorized production read-only audit and review, one
atomic migration should:

1. lock `exercise_library` and run guarded zero-invalid-row/catalog preflight;
2. create one hardened trigger-only `SECURITY DEFINER` validator function;
3. revoke all unnecessary direct EXECUTE privileges on that function;
4. create one immediate `BEFORE INSERT OR UPDATE OF id, trainer_id, is_custom,
   similar_exercise_id` trigger;
5. validate outgoing links and reject reclassification of referenced canonical
   targets;
6. verify the exact function/trigger/FK/policy state before commit.

### Excluded from migration 31

- application changes;
- automatic data repair or rewrite;
- changes to migration 29 or migration 30;
- RLS policy replacement;
- FK replacement or validation/action changes;
- `similarity_profile` generation/content enforcement;
- archive workflow changes;
- system exercise seed changes;
- migration-ledger repair;
- a new index unless production evidence demonstrates the need.

## Final verdict

**READY TO DESIGN MIGRATION 31.**

The current model, vulnerability, intended target predicate, minimal enforcement
mechanism, preflight gates, and qualification requirements are sufficiently
defined for a future candidate design. This is **not** authorization to create,
apply, or qualify migration 31.

Before migration SQL is authored, the next separately authorized step should be
the production **read-only** catalog/data audit described in section 8 and an
explicit acceptance of these two design decisions:

1. canonical-system-only non-NULL targets;
2. archived canonical targets remain valid at the DB invariant level while the
   UI continues excluding them from new selection.

Any nonzero invalid-row count or disagreement with those decisions changes the
candidate scope and is a STOP condition.
