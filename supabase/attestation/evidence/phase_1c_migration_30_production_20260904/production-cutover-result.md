# Migration 30 production cutover result

Recorded date: `2026-09-04`  
Production project: `coachFlow`  
Production ref: `hcmkxgdavtxeeekvucis`  
Migration: `20260904120000_harden_workout_cross_reference_integrity.sql`  
Migration SHA-256: `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91`

This file records the operator-confirmed results supplied after completion of
the manual production cutover. It is not a substitute for raw SQL Editor
exports and does not invent unavailable URLs, timestamps, or result metadata.

| Stage | Confirmed result |
| --- | --- |
| Disposable qualification | QUALIFIED |
| Corrected runtime pgTAP | 56/56 PASS; failed 0; `not ok` 0; diagnostics `[]` |
| Production read-only preflight | 7/7 PASS |
| PRE-CUTOVER | PASS |
| SQL Editor APPLY | PASS; `Success. No rows returned.` |
| Post-apply factual verification | 7/7 PASS |
| Ledger before repair | Exact migrations 1-29; migration 30 absent |
| Metadata-only ledger repair | PASS |
| Final post-ledger verification | 7/7 PASS |
| Final ledger | Exact migrations 1-30; migration 30 count 1 |
| Final rollout status | COMPLETE |

## Verified invariants

- All four migration-30 cross-reference gates passed with zero invalid
  references.
- The exact twelve command-specific policies were present and the three
  superseded broad policies were absent.
- All four affected FKs remained valid and their delete actions were unchanged.
- No unexpected application-data rewrite occurred.
- Migration 29 policy invariants remained valid.
- Migration 29 WTE references remained 169 valid / 0 invalid.
- There were no production blockers within migration 30's approved scope.

## pgTAP history

The first pgTAP run was 50/56 because six test assertions used the wrong
`throws_ok` overload. Only the test harness was corrected; migration 30 did not
change between runs. The evidence-safe corrected run was 56/56 PASS with zero
failures, zero `not ok` assertions, and no diagnostics.

## Frozen cutover hashes

| Artifact | SHA-256 |
| --- | --- |
| Production apply SQL | `41cc5f3e0cf314d84c4a96d36a21c081653680c1b6e65ecc3400f4f510dd6152` |
| Post-apply factual verifier | `73f3c8a6394d7ed3aae0fb291e6eb48117a3f1c0f25c8768c7da83e371e1dc82` |
| Metadata-only ledger repair | `b584b333d7e5f99c951cff1186c906ee3f5c84b997c9605a51490dd74f716c60` |
| Final post-ledger verifier | `ed41b51a587bbb9a42373f7b9e6eec5985b5840ed214edd4a93e6e18c3034417` |
| Production cutover runbook | `837836bbdb0e68fe4d1ea17e5e1683f1a88cbd9a2d45f73e3f0ceaedd89867a9` |

`exercise_library.similar_exercise_id` was intentionally deferred and was not
changed by migration 30.

