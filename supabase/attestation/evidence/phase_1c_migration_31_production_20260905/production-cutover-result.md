# Migration 31 production cutover result

Recorded date: `2026-09-05`  
Production project: `coachFlow`  
Production ref: `hcmkxgdavtxeeekvucis`  
Migration: `20260904130000_harden_similar_exercise_integrity.sql`  
Frozen migration SHA-256: `ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e`

This file records the operator-confirmed results supplied after the manual
production rollout. It is a factual summary, not a reconstruction of raw SQL
Editor output.

| Stage | Confirmed result |
| --- | --- |
| Disposable qualification | COMPLETE |
| Disposable atomic apply | PASS |
| Disposable post-apply verifier | 6/6 PASS |
| Disposable pgTAP | 44/44 PASS |
| Disposable concurrency | C1-C4 PASS |
| Disposable cleanup and baseline restoration | PASS; temporary `pg_cron` removed; residue `0/0/0/0` |
| Corrected production read-only preflight | 9/9 PASS; every `invalid_count=0`, `passed=true`, `preflight_go=true` |
| Production apply | PASS |
| Post-apply-before-ledger verifier | 7/7 PASS |
| Ledger before Migration 31 repair | Exact migrations 1-30; Migration 31 absent |
| Corrected metadata-only ledger repair | PASS |
| Corrected final post-ledger verifier | 9/9 PASS; every `invalid_count=0`, `passed=true`, `post_ledger_go=true` |
| Final ledger | 31 rows; first `20260526000000`; last `20260904130000`; Migration 31 count 1 |
| Final rollout status | COMPLETE |

## Final factual verification

- Migration 31 validator-function security: PASS.
- Migration 31 trigger shape: PASS.
- Similarity schema, self-FK, RLS, and index unchanged: PASS.
- Similarity data invariant: PASS.
- Migration 29 factual regression: PASS.
- Migration 30 factual regression: PASS.
- Frozen Migration 31 candidate factual compatibility: PASS.

## Non-mutating verifier and harness defects

1. The initial production preflight failed with SQLSTATE `42703` because the
   read-only verifier referenced `item` through a defective alias/scope. The
   verifier was corrected without changing candidate semantics. The failed
   SELECT made no production change.
2. The initial Migration 31 metadata-only ledger repair retained Migration 30's
   stale precondition and expected migrations 1-29 instead of the observed
   exact 1-30 ledger. Its exception occurred before the `INSERT`; the enclosing
   transaction persisted no ledger change. The corrected guarded repair then
   inserted only the Migration 31 metadata row and passed.
3. The initial post-ledger verification execution exposed stale Migration 30
   checks, including an exact-1-to-30 expectation. It was read-only, returned
   false gates, and made no change. The corrected Migration 31 verifier then
   passed 9/9.

No failed verifier attempt modified production state. Migration 31 was not
rerun, and the candidate was never changed during these corrections.

## Finalized local cutover artifacts

| Artifact | SHA-256 |
| --- | --- |
| Production preflight | `fac3f5f1087062e84747f9b9a82488917a794073d14b4419b9853b39823c00e9` |
| Production apply bundle | `6b55fae21e06583dd01c53a19fc55d54ae063ae39f03efb7859e51a77ad543f7` |
| Post-apply-before-ledger verifier | `e3382f0dd7a1f9dd1f6d152831efa59594fd4866b01c29065ca321a5dbe7f0f9` |
| Corrected metadata-only ledger repair | `516198d4c9f9f00b24d63fae4c07be3dfcf2722ccdb133427681a74e7034641c` |
| Corrected post-ledger verifier | `5165ad05ce68642d167b053c76fcad831cc969365b1f3ef686aff4446af53aed` |

