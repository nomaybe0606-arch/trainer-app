# Production ledger recovery evidence — 2026-09-03

Status: pre-repair and post-repair snapshots captured. The metadata-only
ledger recovery for migrations 1-28 succeeded. Migration 29 was not applied.

The first pre-repair CLI `migration list --linked` connection attempt timed
out before the dry-run and before any repair command. Its sanitized output is
recorded in `cli/00-migration-list-timeout.txt`. The stop condition was obeyed;
no automatic retry or fallback metadata write was performed.

`cli/01-dns-diagnostic.txt` records the subsequent read-only diagnosis. The
local resolver returned the same non-authoritative address pair for the direct
database and Session Pooler host, while independent DNS-over-HTTPS returned the
expected distinct direct IPv6 and AWS pooler records. Any future probe must use
the verified Session Pooler hostname with the CLI HTTPS DNS resolver.

`cli/02-pooler-password-missing.txt` records the first pooler probe. Network
routing reached the pooler, but the locally generated URL contains a username
and no password component, so SCRAM authentication stopped before a database
session was established. No repair or fallback write followed.

`ledger-pre-repair.csv` was exported from the complete read-only
`supabase/preflight/migration_ledger_recovery_snapshot.sql` result supplied by
the operator for the production `coachFlow` project.

SHA-256 (`ledger-pre-repair.csv` raw bytes):
`06996e750e6357e9f843246555c649351fdfbcaf5d6578b053d670b9b9f4b630`.

`ledger-post-repair.csv` records the complete post-repair snapshot supplied by
the operator. Its migration ledger contains exactly 28 versions: the first is
`20260526000000`, the last is `20260812120000`, and migration
`20260813120000` is absent and remains pending.

SHA-256 (`ledger-post-repair.csv` raw bytes):
`f770fb5fe22c6e9d6abae13e84ec231fa7a933ac7273cbfcc60fd21c7ecaf6af`.

Sections 02-26 are identical to `ledger-pre-repair.csv`. Therefore the
application schema and data, RLS policies, functions, triggers, constraints,
extensions, and ACL metadata did not change during the ledger recovery.

Acceptance observations:

- exactly 26 snapshot sections are present;
- `01_migration_ledger` contains zero versions;
- versions 1–28 are not replayed by this procedure;
- `20260813120000` must remain pending during ledger recovery;
- the before/after comparison must allow only section 01 to change;
- section 25 must remain identical so row fingerprints stay comparable.

The differing physical `trainer_profiles.city` column position found during
candidate qualification is already represented by the production-specific
section 02 fingerprint. It must remain byte-for-byte stable across metadata-only
ledger recovery.
