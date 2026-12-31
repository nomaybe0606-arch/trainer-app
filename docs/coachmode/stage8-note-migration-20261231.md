# CoachMode: remaining-set replacement note migration
Status: applied in production Supabase Cloud on 2026-12-31, after explicit owner authorization to proceed without a preliminary backup.
Migration `20261231150000_preserve_source_note_on_remaining_replacement.sql` is byte-identical to the reviewed candidate 6545d64 (SHA-256 af1e5ad70d54c4bc941d5be1f555453fb11d2b0ca8dd0d62ff9621b1f39e4d3a).

- Prior ledger: 49 versions, all matching main. Supabase CLI dry run identified exactly this migration. Applied via official db push, --skip-vault, no seed or roles. Ledger: 50, exactly one new statement.
- The existing SECURITY DEFINER wrapper is replaced in place, not dropped. OID, owner, ACL, search path, direct anon/authenticated denial, dependent functions, table RLS and policy digest remained identical. No historical DML/backfill was executed by the migration.
- Read-only aggregate counts and digests for completed workouts, exercises and sets matched before/after. No customer data was changed or exported.
- Isolated synthetic database: 24/24 checks pass; A → B → A preserves original notes and completed facts (400+300 kg), destination note empty, anonymous access denied. No production synthetic records.
- Older frontend clients can still re-copy notes via a later stale snapshot; keep clients on the published frontend. No changes to application source or media in this sync. Previous frontend 9612887 preserved; this commit synchronizes only migration, generated bundle and this note.
- Backup not created or configured; production auth, registration, SMTP, payments, AI and infrastructure unchanged.
