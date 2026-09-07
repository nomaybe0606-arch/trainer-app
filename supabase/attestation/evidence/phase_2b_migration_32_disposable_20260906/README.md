# MIGRATION 32 — DISPOSABLE AUTHORING & QUALIFICATION

## Current status

Disposable authoring and qualification are complete: PASS.

- Disposable ref: `wawvjwniavdmnzyozlbj`
- Forbidden production ref: `hcmkxgdavtxeeekvucis`
- Production touched: NO
- Migration 32 ledger write performed: NO
- Corrected candidate disposable application: completed by operator
- Transactional pgTAP qualification: 29/29 PASS
- Hosted RPC qualification: 20/20 PASS
- Hosted cleanup: PASS (`clients=0`, `custom exercises=0`, 2 auth users deleted)
- Disposable ledger baseline verification: PASS (exact 1-28, read-only)
- Final read-only verification: 5/5 PASS
- Local regression checks and production build: PASS

## Observed evidence so far

- The initial candidate revision applied its three function objects on the
  disposable database and passed the 3/3 read-only function security/ACL check.
- The first hosted create call then failed before business mutation with
  SQLSTATE `42601`: `WITH ORDINALITY cannot be used with a column definition
  list`.
- The hosted harness executed its `finally` cleanup path.
- The three initial-revision RPC functions were subsequently dropped from the
  disposable database. The Migration 32 ledger remained unchanged.
- The canonical candidate was corrected locally by parsing ordered JSONB
  elements through `jsonb_array_elements(... ) WITH ORDINALITY`.
- A concurrency review added a parent-workout version bump after replace so a
  waiting aggregate save can reject a stale payload.
- Local typecheck, lint, domain checks, Phase 2A.5 checks, Migration 32 scope
  checks, DB checks, and production build pass. The build has only the existing
  bundle-size warning.
- The corrected transactional pgTAP run returned `1..29`, all 29 assertions
  `ok`, and no `not ok` result. Its explicit transaction rolled back.
- The hosted disposable run passed all 20 scenarios, reported
  `production_touched=false`, and completed cleanup with zero client and custom
  exercise residue. Before the run, it removed two test auth users left by an
  intentionally interrupted earlier harness process.
- An initially prepared Migration 32 metadata-only ledger repair incorrectly
  assumed the disposable ledger was exact 1-31. The observed ledger was the
  established exact 1-28 baseline. Its guard raised before `INSERT`, so the
  failed attempt made no ledger change. The write step was removed from the
  qualification package and replaced by a read-only exact-baseline verifier.

## Evidence files

The following factual outputs were retained without credentials:

- `pgtap-result.md`
- `hosted-rpc-result.json`
- `ledger-result.md`
- `final-readonly-result.md`
- `regression-checks.md`

No separate corrected-candidate `00_postapply_verify.sql` output artifact was
retained. Factual presence and security/ACL state of all three RPCs are instead
confirmed by the retained final 5/5 read-only result and by their successful
hosted authenticated execution. No missing output was synthesized.

## Final verdict

- Migration 32 authored: YES
- Disposable qualification: PASS
- Exact Migration 32 scope preserved: YES
- Safe to prepare a separate production preflight package: YES
- Production touched: NO
- Production rollout prepared or started: NO
