# CoachFlow Phase 1C Migration 31 production rollout attestation

Status: **COMPLETE**  
Recorded date: `2026-09-05`  
Production project: `coachFlow`  
Production project ref: `hcmkxgdavtxeeekvucis`  
Disposable project ref: `wawvjwniavdmnzyozlbj`  
Migration version: `20260904130000`  
Migration: `supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql`  
Frozen migration SHA-256: `ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e`

## Final verdict

Migration 31 was qualified on the disposable project, applied to production
through the operator-driven Supabase SQL Editor rollout, factually verified,
and recorded once through the separately guarded metadata-only ledger repair.
The final read-only verification passed all nine checkpoints and confirmed an
exact migration ledger spanning migrations 1-31.

**PHASE 1C MIGRATION 31 PRODUCTION ROLLOUT: COMPLETE**

Migration 31 must not be reapplied. Its ledger row must not be repaired again
without a separately reviewed incident process.

## Qualification and rollout chain

| Stage | Confirmed result |
| --- | --- |
| Disposable atomic apply | PASS |
| Disposable factual post-apply verifier | 6/6 PASS |
| Disposable pgTAP | 44/44 PASS |
| Disposable concurrency qualification | C1-C4 PASS |
| Disposable cleanup | PASS |
| Temporary `pg_cron` teardown | Removed; baseline restored |
| Disposable final residue | `0/0/0/0` |
| Corrected production preflight | 9/9 PASS / GO |
| Production Migration 31 apply | PASS |
| Production post-apply-before-ledger | 7/7 PASS |
| Corrected metadata-only ledger repair | PASS |
| Production final post-ledger verification | 9/9 PASS / GO |
| Final production ledger | Exact migrations 1-31; Migration 31 exactly once |

## Production factual outcome

- Final ledger count: 31.
- First ledger version: `20260526000000`.
- Last ledger version: `20260904130000`.
- Migration 31 ledger-row count: 1.
- Every final checkpoint reported `invalid_count=0`, `passed=true`, and
  `post_ledger_go=true`.
- Validator function security passed.
- Validator trigger shape passed.
- Similarity schema, validated self-FK, RLS, and index remained unchanged.
- Similarity data invariant passed.
- Migration 29 factual regression passed.
- Migration 30 factual regression passed.
- Frozen Migration 31 candidate factual compatibility passed.

## Non-mutating defect history

1. The initial production preflight contained a read-only SQL alias/scope
   defect and failed with `ERROR 42703: column "item" does not exist`. It was
   corrected without changing candidate semantics.
2. The initial metadata-only ledger repair contained a stale Migration 30
   precondition requiring migrations 1-29. With the production ledger correctly
   at exact migrations 1-30, it raised an exception before the `INSERT`; no
   ledger change persisted. The corrected guarded repair then passed.
3. The initial post-ledger verification execution contained stale Migration 30
   checks and returned false gates. It was read-only and made no changes. The
   corrected Migration 31 verifier passed 9/9.

All failed verifier attempts were non-mutating. Migration 31 itself was never
rerun or modified during the verifier and harness corrections.

## Frozen and finalized artifacts

| Artifact | SHA-256 |
| --- | --- |
| [Frozen Migration 31 candidate](../migrations/20260904130000_harden_similar_exercise_integrity.sql) | `ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e` |
| [Corrected production preflight](../cutover/20260904130000_production_preflight_readonly.sql) | `fac3f5f1087062e84747f9b9a82488917a794073d14b4419b9853b39823c00e9` |
| [Production apply bundle](../cutover/20260904130000_production_apply.sql) | `6b55fae21e06583dd01c53a19fc55d54ae063ae39f03efb7859e51a77ad543f7` |
| [Post-apply-before-ledger verifier](../cutover/20260904130000_production_postapply_before_ledger.sql) | `e3382f0dd7a1f9dd1f6d152831efa59594fd4866b01c29065ca321a5dbe7f0f9` |
| [Corrected metadata-only ledger repair](../cutover/20260904130000_metadata_only_ledger_repair.sql) | `516198d4c9f9f00b24d63fae4c07be3dfcf2722ccdb133427681a74e7034641c` |
| [Corrected final post-ledger verifier](../cutover/20260904130000_production_post_ledger_verification.sql) | `5165ad05ce68642d167b053c76fcad831cc969365b1f3ef686aff4446af53aed` |

## Evidence

- [Production evidence index](evidence/phase_1c_migration_31_production_20260905/README.md)
- [Production cutover result](evidence/phase_1c_migration_31_production_20260905/production-cutover-result.md)
- [Final ledger result](evidence/phase_1c_migration_31_production_20260905/ledger-final-31.md)
- [Production preflight result](evidence/phase_1c_migration_31_production_preflight_20260905/preflight-result.json)

These records contain operator-confirmed factual summaries. They do not claim
that unprovided raw SQL Editor exports were captured in the repository.

## Closure controls

- Do not execute Migration 31 again through SQL Editor or a migration runner.
- Do not repeat its ledger repair absent a separately approved investigation.
- Do not modify the frozen Migration 31 file after production application.
- Any further schema change requires a new reviewed migration. Migration 32 is
  not prepared or authorized by this attestation.
