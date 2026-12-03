# CoachFlow RU/CIS PostgreSQL preparation

## Current path: M46 official self-hosted Supabase

Use `deploy/timeweb/RUNBOOK.txt` and `scripts/timeweb/*`. The updated
`copy-manifest.json` inventories 43 public tables, private operation receipts,
Auth/Storage and migration history. `validate_copy_readonly.sql` is a quick
read-only inventory; the migration CLI performs full row/metadata verification.

The identity replacement SQL and copy flow below are HISTORICAL proposals.
Do not apply `0001_identity_and_request_context.sql`, change the application to
`timeweb-api`, or run those old proposals for the Docker/Supabase migration.
No source freeze or live restore is authorized by running a preparation check.

These files are offline migration assets for a future Timeweb PostgreSQL
environment. They are intentionally outside `supabase/migrations` and are not
applied by the existing Supabase migration tooling.

## Safety boundary

- Do not run these files against the Global Supabase project.
- Do not put production credentials in this directory.
- `0001_identity_and_request_context.sql` is a draft target schema, not a
  migration for the current application.
- `validate_copy_readonly.sql` contains read-only post-copy checks.
- `copy-manifest.json` defines dependency order; it does not export or import.

## Planned copy flow

1. Take a consistent read-only source snapshot.
2. Provision an empty RU database and enable `pgcrypto`.
3. Apply reviewed RU schema, identity and adapted RLS bundles.
4. Import identity users first, preserving UUID and bcrypt hash.
5. Import public data according to `copy-manifest.json`.
6. Install reviewed functions/triggers/grants.
7. Run `validate_copy_readonly.sql` on both environments and compare results.
8. Run A/B tenant isolation and RPC qualification in the RU environment.

Timeweb's native PostgreSQL import is not sufficient by itself because roles,
extensions, Supabase Auth semantics, grants and adapted RLS require explicit
installation and review.

