# Phase 1C migration 31 production rollout evidence

Recorded date: `2026-09-05`  
Production project: `coachFlow`  
Production ref: `hcmkxgdavtxeeekvucis`  
Disposable ref: `wawvjwniavdmnzyozlbj`  
Migration version: `20260904130000`  
Status: **COMPLETE**

This directory records the operator-confirmed production outcome for Migration
31. It contains factual summaries supplied after the manual rollout. It does
not reconstruct unavailable raw SQL Editor output, timestamps, or metadata.

## Evidence files

- [Production cutover result](production-cutover-result.md)
- [Final exact ledger result](ledger-final-31.md)
- [Production preflight result](../phase_1c_migration_31_production_preflight_20260905/preflight-result.json)
- [Production rollout attestation](../../PHASE_1C_MIGRATION_31_PRODUCTION_ROLLOUT_ATTESTATION.md)

## Frozen candidate

- File: `supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql`
- SHA-256:
  `ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e`
- Candidate changed during verifier or harness correction: **no**

## Confirmed completion chain

1. Disposable atomic apply, post-apply 6/6, pgTAP 44/44, and concurrency
   C1-C4 passed.
2. Disposable cleanup, temporary `pg_cron` removal, baseline restoration, and
   final residue `0/0/0/0` passed.
3. Corrected production read-only preflight passed 9/9 with GO.
4. Production apply passed.
5. Post-apply-before-ledger verifier passed 7/7.
6. Corrected metadata-only ledger repair passed.
7. Corrected final post-ledger verifier passed 9/9.
8. Final production ledger is exact migrations 1-31 with Migration 31 exactly
   once.

The recorded verifier defects were non-mutating. No failed verifier attempt
changed production state.
