# Phase 2C — Migration 32 production rollout evidence

Recorded date: `2026-09-07`  
Production project: `coachFlow`  
Production ref: `hcmkxgdavtxeeekvucis`  
Migration version: `20260906120000`  
Status: **COMPLETE**

This directory records operator-confirmed results from the manual production
rollout. It is a factual summary and does not reconstruct unavailable raw SQL
Editor exports or timestamps.

## Evidence files

- [Production cutover result](production-cutover-result.md)
- [Final exact ledger result](ledger-final-32.md)
- [Production preflight evidence](../phase_2c_migration_32_production_preflight_20260906/README.md)
- [Production rollout attestation](../../PHASE_2C_MIGRATION_32_PRODUCTION_ROLLOUT_ATTESTATION.md)

## Frozen candidate

- File: `supabase/migrations/20260906120000_transactional_workout_mutations.sql`
- SHA-256: `5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084`
- Candidate changed during rollout or verifier correction: **no**

## Confirmed completion chain

1. Corrected production read-only preflight passed 9/9 with GO.
2. Production apply completed transactionally; three M32 functions were
   factually present and M32 remained ledger-absent.
3. Corrected immediate post-apply verifier passed 7/7 with GO.
4. Guarded metadata-only repair inserted the single M32 ledger row and passed.
5. Final read-only verifier passed 6/6 with GO.
6. Final ledger is exact migrations 1–32 with M32 exactly once.

The six legacy negative-order rows remain a deferred non-blocking warning.
No application-table data cleanup was performed.
