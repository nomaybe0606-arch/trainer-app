# Migration 32 production cutover result

Recorded date: `2026-09-07`  
Production ref: `hcmkxgdavtxeeekvucis`  
Migration: `20260906120000_transactional_workout_mutations.sql`  
Frozen SHA-256: `5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084`

| Stage | Confirmed result |
| --- | --- |
| Production preflight | 9/9 PASS; every gate true |
| Migration apply | PASS; transaction committed; 3 functions present; M32 ledger count 0 |
| Immediate post-apply | 7/7 PASS; every gate true |
| Metadata-only ledger record | PASS |
| Final verification | 6/6 PASS; every gate true |
| Final ledger | Exact 1–32; M32 exactly once |
| Rollout residue | Zero |

## Final factual verification

- All three M32 RPC signatures are present with no unexpected overloads.
- Functions are `SECURITY DEFINER`, return `uuid`, use PL/pgSQL, and fix
  `search_path=pg_catalog`.
- `authenticated` can execute; `anon` and `PUBLIC` cannot. The Supabase-managed
  `service_role` execute grant is retained.
- Required schema, FKs, unique order index, and RLS remain valid.
- Ownership/reference and blocking workout-data invariants pass.
- Migration 29–31 regression checks pass.
- No M32 fixture or test-trigger residue exists.

## Non-mutating verifier history

The first immediate verifier classified the expected Supabase-managed
`service_role` execute grant as invalid. A subsequent diagnostic SELECT first
failed with SQLSTATE `42P01` because of a verifier alias error. Both operations
were read-only and changed nothing. The diagnostic then confirmed the three
functions had the intended owner, security, signatures, and ACLs. Only the
verifier was corrected; Migration 32 was neither changed nor reapplied. The
corrected immediate verifier passed 7/7 before the ledger write.

## Intended production writes

Production changes were limited to the transactional creation and ACL/comment
configuration of the three Migration 32 RPCs, followed by exactly one guarded
metadata ledger row. No application-table data, prior ledger row, frontend,
Auth configuration, deployment, monitoring, backup, or unrelated subsystem
was changed as part of this rollout.

The six historical negative-order rows remain unchanged and are recorded as
`WARN / NON-BLOCKING` deferred cleanup.

## Finalized artifacts

| Artifact | SHA-256 |
| --- | --- |
| Frozen Migration 32 candidate | `5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084` |
| Corrected production preflight | `ba810b512c47a6c1cd651d02d2bd6bc750f309b510f66bb792a05972d237b09e` |
| Production apply bundle | `5bd37a45b8ab958f22a98ac1bc27c55e4bee597119866d7bdf9ae07c905daff5` |
| Corrected post-apply verifier | `cd077f055063709a659e1999df4f5052a47935f7535c931920b323775e646a2d` |
| Metadata-only ledger repair | `b6ce53ef35711b2ecd662b4a86db8930af3b92c56245f715011f5ecac551c24e` |
| Final post-ledger verifier | `fb59ca70336373487addb0184037a559ce738c38b6f3017acd10ad44e2c0d518` |
