# Phase 1C migration 30 production rollout evidence

Recorded date: `2026-09-04`  
Production project: `coachFlow`  
Production ref: `hcmkxgdavtxeeekvucis`  
Migration version: `20260904120000`  
Status: **COMPLETE**

This directory records the operator-confirmed production outcome for migration
30. It contains no credentials, executable SQL, reconstructed SQL Editor raw
output, or invented external metadata.

## Evidence files

- [Production cutover result](production-cutover-result.md)
- [Final exact ledger result](ledger-final-30.md)
- [Production rollout attestation](../../PHASE_1C_MIGRATION_30_PRODUCTION_ROLLOUT_ATTESTATION.md)
- [Approved production preflight result](../phase_1c_migration_30_production_preflight_20260904/preflight-result.json)
- [Disposable qualification result](../phase_1c_migration_30_disposable_20260904/qualification-result.md)
- [Corrected pgTAP result](../phase_1c_migration_30_disposable_20260904/corrected-pgtap-sql-editor-result.md)
- [Cutover runbook](../../../cutover/20260904120000_PRODUCTION_CUTOVER_RUNBOOK.md)

## Frozen identifiers

- Migration SHA-256:
  `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91`
- Production preflight evidence SHA-256:
  `95ae5500f384426499948c167a91886c7912bacce3495ce4a2205073fd1a5ad8`

The rollout followed the approved sequence: qualification, production
read-only preflight, PRE-CUTOVER, APPLY, post-apply factual verification,
metadata-only ledger repair, post-ledger verification, COMPLETE.

