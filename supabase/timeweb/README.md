# CoachMate — Supabase M46 migration preparation

## Active path

Use deploy/timeweb/RUNBOOK.txt and scripts/timeweb/*. The accepted target is
OFFICIAL self-hosted Supabase through Docker, with the existing Supabase SDK,
Auth, auth.uid(), PostgREST, Realtime, RPC and RLS. No replacement Auth/backend
or timeweb-api provider is required.

copy-manifest.json inventories 43 public tables, private operation receipts,
all M1–M46 migrations and the relational/legacy AI structures. Auth/Storage
inventory is dynamic. validate_copy_readonly.sql is a quick read-only check;
the migration CLI performs the full row/metadata/permission verification.

freeze-source.sql and unfreeze-source.sql are future cutover tools, not
canonical migrations. They have been tested only on synthetic data. Running
a preparation check does not authorize a live source freeze or restore.

## Superseded proposal

0001_identity_and_request_context.sql and server/src were prepared for an
older custom backend. Keep them as historical source, but DO NOT apply that
identity SQL, switch to timeweb-api, replace auth.uid(), or follow the old
16-table copy procedure for the accepted Docker migration.

## Safety boundaries

- Do not apply preparation SQL to the working Supabase project.
- Keep source credentials, private keys, backups and database dumps outside Git.
- Use only a marked empty isolated target for rehearsal/import.
- Preserve Auth UUID/bcrypt, RPC/RLS/ACL, migration history, receipts and finance.
- Do not re-import legacy AI, reissue credits/Trial or reset reservations.
- Import once, compare counts/checksums/metadata and qualify real Auth/RLS.
- Follow the single-writer and rollback rules from RUNBOOK before cutover.
