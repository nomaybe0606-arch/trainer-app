# Migration 32 disposable ledger-baseline result

- Target: disposable `wawvjwniavdmnzyozlbj`
- Verification file: `supabase/rehearsal/20260906120000_m32/01_ledger_baseline_readonly.sql`
- Operation classification: strictly read-only
- Observed checkpoint: `01_disposable_ledger_baseline_exactly_1_to_28`
- Observed `invalid_count`: `0`
- Observed `passed`: `true`
- Observed `baseline_go`: `true`
- Observed ledger count: `28`
- Observed last version: `20260812120000`
- Migration 32 ledger write performed: NO

The successful gate requires all and only migrations 1-28, no duplicate or
missing versions, and zero ledger rows for qualification-only migrations
29-32.

An earlier metadata-only repair attempt was rejected before its `INSERT`
because it incorrectly expected ledger 1-31. The exception aborted its explicit
transaction, so that failed attempt made no ledger change.
