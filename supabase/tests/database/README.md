# Database integration test matrix

Runtime RLS tests require a local Supabase stack. The current environment has no
Supabase CLI, Docker, or `supabase/config.toml`, so the matrix below is not marked
as executed by the static checks.

`npm.cmd run check:db-rebuild` is the opt-in runner. When local Supabase is
available, execute the prepared pgTAP cases for these transactions:

## Exercise library

1. User A inserts and edits an owned `is_custom = true` exercise.
2. User B cannot select, update, or delete User A's custom exercise.
3. User A cannot insert `is_custom = false`.
4. User A cannot update custom `true` to system-like `false`.
5. User A and User B can read a seeded system exercise.
6. Neither user can update or delete a seeded system exercise.

## Templates

1. User A inserts and edits an owned private template.
2. User B cannot select, update, or delete User A's private template.
3. User A cannot insert or update `is_global = true`.
4. User A cannot insert or update `category = 'global'` in any letter case or
   with surrounding whitespace.
5. Both users can read seeded system templates and their exercises.
6. Neither user can mutate a system template or its exercises.
7. Update/delete denial must assert both affected-row count and unchanged state,
   because PostgREST may report zero affected rows instead of an SQL exception.

All fixtures must run inside a rollback transaction and must not use a linked or
remote project.

## Phase 1C cross-reference candidate

`rls_workout_cross_references.test.sql` is the rollback-isolated migration-30
qualification suite. It declares 56 assertions covering workout template targets,
current/original workout exercise targets, hidden-exercise upsert behavior,
anonymous and cross-tenant denial, historical-row readability, unchanged FK
actions/nullability, and the exact command-specific policy catalog.

Run it only after migration `20260904120000` on a clean local or disposable
database. It is not production-safe test SQL because it creates temporary
fixtures before its final ROLLBACK.

## Phase 1C similar-exercise candidate

`rls_similar_exercise_integrity.test.sql` is the rollback-isolated migration-31
qualification suite. It declares 44 assertions for canonical-only similarity
targets, archived-canonical and NULL semantics, source/target reclassification,
the existing FK `SET NULL` action, RLS regression, trigger-function security,
and migration-29/30 invariants.

The suite is only one gate. Qualification must also follow
`supabase/rehearsal/20260904130000_SIMILAR_EXERCISE_QUALIFICATION_RUNBOOK.md`,
including pre/post data fingerprints, residue checks, and the mandatory
two-session delete/reclassification race matrix. Migration 31 has not been
runtime-qualified merely because this file exists or passes static counting.
`transactional_workout_mutations.test.sql` is the disposable/local-only
Migration 32 pgTAP suite. It covers the three atomic RPCs, ownership rejection,
and deterministic rollback injection; its explicit transaction always rolls
back fixtures and test-only triggers.

`exercise_groups.test.sql` is the rollback-isolated exercise-group foundation
suite. Its 20 assertions cover grouped aggregate save, superset/triset slot
cardinality, singleton dissolution, full and repeated partial replacement,
slot-safe reorder, cross-tenant rejection, injected rollback, grouped merge,
and exact template-to-workout group materialization. Run it only after migration
`20260908120000` on a clean local or disposable database, never production.

`pro_personalization.test.sql` is a rollback-isolated qualification suite for
`20260914120000_add_pro_personalization.sql`. Its 9 assertions cover null-safe
client colors, palette validation, cross-trainer client isolation, favorite
creation, visibility, and cross-trainer delete protection. Run it only on a
local or disposable database after applying the new migration, never production.
