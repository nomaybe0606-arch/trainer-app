# Adapted migration 30 disposable rehearsal path

Date: 2026-09-04  
Disposable target: `DELETE-ME-CoachFlow-Rehearsal`  
Disposable ref: `wawvjwniavdmnzyozlbj`  
Production ref (forbidden): `hcmkxgdavtxeeekvucis`  
Execution status: **package prepared; qualification not run**

## Read-only factual state

The disposable was inspected only with explicitly targeted read-only queries.
The existing migration 29 post-apply verifier returned all seven checkpoints
as passing.

Ledger state:

- exactly 28 versions;
- first `20260526000000`;
- last `20260812120000`;
- exact expected migrations 1–28, with no differences;
- `20260813120000` absent;
- `20260904120000` absent.

Factual schema/RLS state:

- migration 29 policy checkpoints: 3/3 target tables PASS;
- migration 29 expected policy matrix: 12 policies;
- migration 29 WTE cross-reference checkpoint: PASS, 24 valid and 0 invalid;
- migration 29 row invariants: PASS, 0 invalid exercises and 0 invalid templates;
- migration 29 dependency issues: 0;
- pre-migration-30 source policies: exactly three legacy `FOR ALL` policies;
- migration 30 candidate policies present: 0.

Therefore migration 29 is factually applied but absent from this disposable's
ledger. Migration 30 is neither in the ledger nor factually applied.

## Selected minimal apply path

Use only:

`supabase/rehearsal/hosted_apply_30_candidate_ledger_1_28_manual_29.sql`

The new bundle:

- is a separate generated artifact; the original empty-ledger bundle remains;
- requires the exact ledger versions 1–28;
- requires the exact factual migration 29 policy matrix;
- requires the exact three pre-migration-30 source policies;
- embeds only the frozen migration 30 candidate;
- applies migration 30 atomically inside one transaction;
- performs no migration-ledger DML;
- verifies after apply that the ledger is still exact 1–28;
- does not contain or reapply migrations 1–29.

After a separately authorized apply, use the matching read-only checkpoint file:

`supabase/rehearsal/hosted_candidate_30_ledger_1_28_checkpoints.sql`

Only the prerequisite-ledger checkpoint differs from the original checkpoint
package. Candidate policy, cross-reference and FK-action checks are retained.

## Static verification

- migration 30 SHA-256:
  `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91`;
- exact candidate embeddings in the new bundle: 1;
- migration 29 CREATE POLICY statements in the new bundle: 0;
- migrations 1–28 schema creation content in the new bundle: 0;
- ledger INSERT/UPDATE/DELETE statements in the new bundle: 0;
- runtime pgTAP plan remains 56 assertions;
- `check:phase1c`: PASS.

No qualification apply, checkpoints or pgTAP runtime test was executed during
this adaptation step. No production command was issued.
