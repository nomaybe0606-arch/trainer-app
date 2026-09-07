# Phase 1C `similar_exercise_id` production read-only audit evidence

Date: `2026-09-04`

Production project: `coachFlow`

Production ref: `hcmkxgdavtxeeekvucis`

Audit status: **8/8 PASS — GO**

The audit executed one read-only checkpoint statement from:
`supabase/preflight/20260904130000_similar_exercise_integrity_readonly.sql`.
The production ref was supplied explicitly. No schema, data, RLS, ACL,
function, trigger, or migration-ledger write was executed.

## Frozen inputs

| Artifact | SHA-256 |
| --- | --- |
| Read-only audit SQL | `7b7f6aa17f7bb234d1d1691010b447dec17215ed230a40c83fe817329940a507` |
| Phase 1C similarity audit/design | `e6f20f366dfabe5411dfd1b98536ef1aa3624c4c80d0f25ad8a4d8fa2e18d895` |
| Migration 30 | `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91` |

## Result summary

- ledger: exact migrations 1-30; migration 30 count 1;
- migration 29/30 regression issues: 0;
- exercise rows: 328;
- NULL similarity links: 325;
- non-NULL similarity links: 3;
- custom source to canonical target: 3;
- every invalid, missing, own-custom, foreign-custom, self, and cycle count: 0;
- archived custom targets: 0;
- archived canonical targets: 0;
- referenced canonical targets: 3, all active;
- authenticated target reclassification is blocked by migration-29 RLS;
- privileged target reclassification is not yet protected by a validator.

The complete compact checkpoint result is stored in
[`audit-result.json`](audit-result.json). It contains aggregate catalog/data
evidence and no credentials.

## Decisions

1. Canonical/system-only non-NULL targets are consistent with every current
   production row: **CONFIRMED**.
2. Allowing archived canonical targets has no production conflict. There are no
   such current references, so this is a compatibility-preserving design
   decision rather than a behavior exercised by current rows: **CONFIRMED WITH
   ZERO CURRENT INSTANCES**.

Verdict: **READY TO AUTHOR MIGRATION 31 CANDIDATE**. Migration 31 has not been
created or applied.

