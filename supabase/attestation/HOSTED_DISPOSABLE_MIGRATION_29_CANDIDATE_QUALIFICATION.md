# Hosted disposable migration 29 candidate qualification

Status: **prepared, not executed**  
Target scope: **disposable Supabase project only**  
Candidate version: `20260813120000`  
Required SHA-256: `c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d`

## Purpose and prohibitions

This procedure qualifies the revised migration 29 from a clean hosted
disposable baseline. It does not authorize production execution.

- Never run any file in this procedure against production.
- Do not use `supabase db push`, `migration repair`, `migration up` or another
  CLI migration command for this workflow.
- Do not run a bundle unless its opening guard accepts the exact expected
  disposable state.
- Run each SQL file as a complete file with no active SQL Editor selection.
- On any exception, missing final control row, checkpoint `passed = false`,
  TAP `not ok`, timeout or uncertain client outcome: stop. Do not patch or
  rerun automatically.
- Do not edit an auto-generated bundle. Change its canonical migration or
  generator and restart qualification from the clean baseline instead.

## Required files

1. `supabase/rehearsal/hosted_apply_01_23_empty_ledger.sql`
2. `supabase/rehearsal/hosted_smith_collision_fixture.sql`
3. `supabase/rehearsal/hosted_apply_24_29_candidate.sql`
4. `supabase/rehearsal/hosted_candidate_29_checkpoints.sql`
5. `supabase/tests/database/rls_global_content.test.sql`

The candidate bundle is generated from the six canonical migration files
24–29. It contains migration 29 only when the manifest hash equals the required
SHA above.

## Stage 0 — local freeze, no database access

From the repository root:

```powershell
(Get-FileHash -Algorithm SHA256 -LiteralPath 'supabase\migrations\20260813120000_harden_global_content_rls.sql').Hash.ToLowerInvariant()
npm.cmd run check:db
```

Required result:

- hash equals `c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d`;
- all database static checks pass;
- canonical migration count is 29;
- the runtime suite declares `1..75`.

## Stage 1 — clean baseline migrations 1–23

Preconditions for the disposable project:

- `supabase_migrations.schema_migrations` is physically absent;
- none of the 12 CoachFlow application tables exists;
- no CoachFlow function, trigger or RLS policy residue exists;
- `auth.users` contains zero rows.

Run the complete file:

`supabase/rehearsal/hosted_apply_01_23_empty_ledger.sql`

The transaction must commit and return the final control row
`hosted_first23_empty_ledger` with:

- `ledger_relation` null;
- `auth_users = 0`;
- `system_exercises = 35`;
- `global_templates = 7`;
- `template_children = 24`.

If the existing disposable project is not clean, this bundle must refuse to
run. Cleaning/recreating a hosted target is a separately reviewed operation and
is not part of these SQL artifacts.

## Stage 2 — synthetic Smith collision

1. In Dashboard Authentication create exactly one disposable synthetic user
   with an `@example.invalid` address.
2. In a temporary uncommitted copy of
   `supabase/rehearsal/hosted_smith_collision_fixture.sql`, replace its single
   all-zero UUID with that disposable user's UUID. Do not modify the canonical
   repository file.
3. Run the complete temporary SQL in the disposable SQL Editor.

The fixture must commit and return `hosted_smith_collision_fixture` showing the
single trainer-owned custom Smith row with ID
`dad30000-0000-4000-8000-000000000001`. The migration ledger must still be
absent.

## Stage 3 — atomic candidate bundle migrations 24–29

Immediately before execution, independently verify the candidate hash again.
Then run the complete file:

`supabase/rehearsal/hosted_apply_24_29_candidate.sql`

The bundle:

- requires the exact post-23 Smith fixture state and an absent ledger;
- executes canonical migrations 24, 25, 26, 27, 28 and candidate 29 inside one
  explicit transaction;
- executes migration 29's lock and preflight before atomic policy replacement;
- writes no row to `supabase_migrations.schema_migrations`;
- rolls back the whole 24–29 batch on any error;
- verifies the exact canonical policy matrix and zero invalid WTE references
  before commit.

Required final control row:

- `check_name = hosted_candidate_20260813120000_empty_ledger`;
- `candidate_sha256` equals the required SHA;
- `ledger_relation` is null;
- `auth_users = 1`;
- `system_exercises = 293`;
- `system_smith_rows = 0`;
- `synthetic_smith_rows = 1`;
- `global_templates = 7`;
- `template_children = 24`;
- `public_policy_count = 24`;
- `target_policy_count = 12`;
- `invalid_wte_reference_count = 0`.

If the SQL Editor times out or omits the final row, do not rerun the bundle.
Use only the read-only checkpoints below to determine whether commit occurred.

## Stage 4 — read-only checkpoints

Run and export the complete file:

`supabase/rehearsal/hosted_candidate_29_checkpoints.sql`

All four checkpoint categories must return `passed = true`:

1. `01_ledger_state`: zero versions and no candidate ledger row;
2. `02_catalog_invariance`: exact accepted counts and fingerprints for tables/
   columns, indexes, functions, triggers, constraints and extensions;
3. `03_rls_policy_fingerprint`: exact 12-policy canonical target matrix, plus a
   deterministic policy-definition fingerprint for evidence;
4. `04_wte_cross_reference_validation`: zero invalid WTE edges.

Any mismatch blocks qualification even when the candidate bundle returned a
successful exit status.

## Stage 5 — runtime qualification, 75 assertions

Run the complete file:

`supabase/tests/database/rls_global_content.test.sql`

Required output:

- TAP plan `1..75`;
- exactly 75 `ok` assertions;
- zero `not ok` assertions;
- `finish()` reports no failure;
- the final `ROLLBACK` succeeds, leaving no runtime fixtures behind.

The suite covers User A/User B isolation, anonymous writes, administrative
flows, DELETE behavior, parent/child ownership, foreign private exercises and
the permitted own-custom/canonical-system WTE paths.

## Evidence and verdict

Preserve complete, unedited exports for:

- candidate SHA and static checks;
- baseline 1–23 final control row;
- Smith fixture final control row;
- candidate 24–29 full output and final control row;
- all checkpoint result sets;
- full TAP output.

A rehearsal PASS proves only that this exact candidate hash qualified on the
identified disposable target. It is not production apply approval.
