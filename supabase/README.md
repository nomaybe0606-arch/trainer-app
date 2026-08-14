# CoachFlow database workflow

## Source of truth

`supabase/migrations/*.sql` is the only canonical database history.

`manual_apply_all_migrations.sql` is an auto-generated convenience artifact. Do
not edit SQL in the bundle. Regenerate and verify it with:

```powershell
npm.cmd run db:bundle
npm.cmd run check:db-migrations
```

The generator validates migration filenames, unique 14-digit versions, UTF-8,
chronological ordering, and exact bundle/catalog equivalence.

## Empty database versus an existing database

- Empty/new database: apply the ordered migration history once. A local
  `supabase db reset` is the preferred verification path.
- Existing database: apply only versions not already recorded as applied.
- Never rerun the complete bundle against an existing or production database.
  Historical migrations intentionally contain data repairs and destructive
  operations.
- Executing the bundle in SQL Editor does not itself record migration versions.
  Do not mix that workflow with CLI migration history without reconciling the
  recorded versions first.

The generated bundle deliberately adds no transaction wrapper and does not
rewrite historical SQL.

## Static checks available now

```powershell
npm.cmd run check:db
```

This proves that the bundle matches the repository and that the final SQL policy
definitions contain the reviewed system/private invariants. Static checks do not
prove PostgreSQL execution or runtime RLS behavior.

## Local clean rebuild

The opt-in command below is prepared for an environment with Supabase CLI,
Docker, and `supabase/config.toml`:

```powershell
npm.cmd run check:db-rebuild
```

It runs a local-only database reset and then the database tests. It fails with a
prerequisite list instead of silently skipping when the local environment is not
available. Run `supabase init` before the first local rebuild. Never point this
command at a linked or remote database.

## Remote preflight for migration 20260813120000

Do not apply the migration remotely until a separate approval. Before applying:

1. Take a backup/snapshot.
2. Export and compare applied migration versions.
3. Run the read-only file
   `supabase/preflight/20260813120000_harden_global_content_rls.sql`.
4. Confirm both inconsistent-row queries return zero rows.
5. Review the complete system exercise/template result sets. Investigate every
   unknown seed ID and verify the content even for IDs matching seed patterns.
6. Review every returned `pg_policies` row and compare it with repository SQL.
7. Put writes into maintenance mode and apply only the pending migration through
   transactional migration tooling, not statement-by-statement SQL Editor.
8. Run authenticated User A/User B/system
   integration tests.

The migration itself repeats the data and unexpected-policy checks before any
policy change. If a pseudo-global row or unknown permissive policy exists, it
aborts without repairing or deleting anything.

Canonical states introduced by the migration:

- system exercise: `trainer_id IS NULL AND is_custom = false`;
- user exercise: owned by the trainer and `is_custom = true`;
- system template: `trainer_id IS NULL AND is_global = true`;
- user template: owned, `is_global = false`, category other than `global`.

System content remains readable by authenticated users. Direct browser clients,
including an admin-mode account, cannot mutate it. System writes must use a
trusted database migration or a future server-only backend path.

## Remote attestation phase 2

When the remote migration ledger is missing or incomplete, run the supplemental
catalog and data audit before proposing any ledger repair:

```text
supabase/preflight/remote_database_attestation_phase2.sql
```

The file is one read-only `SELECT` and returns a single table with JSON sections
for indexes, function/schema/table ACL, cross-tenant references, the missing
Smith-squat seed probe, full system exercise/template seed content, column
comments, and every physical application FK path. Export the complete result as
CSV and compare it with the canonical migrations. Do not infer that historical
migrations ran merely because a later schema state is equivalent.

The audit does not authorize or perform `migration repair`, `db push`, bundle
execution, grants, policy changes, or seed repair. Those require a separate
reviewed recovery plan, backup, maintenance window, and explicit approval.

## Accepted remote baseline and ledger recovery

The accepted effective baseline is recorded in
`supabase/attestation/remote_baseline_20260812120000.json`. The manifest pins the
first 28 migration filenames and raw-byte SHA-256 values, their A/P/U/A*
attestation classifications, the empty observed remote ledger, and the accepted
data-dependent Smith-squat seed exception. It describes equivalent current
state, not proof that every historical SQL file ran.

Validate the artifact locally with:

```powershell
npm.cmd run check:db-baseline
```

The future metadata-only runbook is
`supabase/attestation/MIGRATION_LEDGER_RECOVERY.md`. It requires local and hosted
disposable rehearsals, a backup/PITR checkpoint, explicit single-version repair
commands, and exact before/after snapshots from
`supabase/preflight/migration_ledger_recovery_snapshot.sql`. It does not
authorize production repair or application of `20260813120000`.
