# CoachFlow Phase 1B production rollout attestation

Status: **COMPLETE**  
Production project ref: `hcmkxgdavtxeeekvucis`  
Migration version: `20260813120000`  
Migration: `supabase/migrations/20260813120000_harden_global_content_rls.sql`

## Final verdict

Migration 29 was successfully applied to production once through the Supabase
SQL Editor. It must not be applied again by SQL Editor, `db push`,
`migration up`, or any other migration runner.

The read-only production post-apply verification completed with **7/7
checkpoints PASS**. The subsequent metadata-only ledger repair completed
successfully and did not execute migration 29 again. The final production
migration ledger contains exactly migrations 1-29.

**Phase 1B status: COMPLETE.**

## Recorded production outcome

| Item | Result |
|---|---|
| Migration 29 apply method | Manual Supabase SQL Editor apply |
| Migration 29 application | Successfully applied once |
| Post-apply verification | 7/7 checkpoints PASS |
| Ledger synchronization | Metadata-only repair completed |
| Final ledger count | 29 |
| First ledger version | `20260526000000` |
| Last ledger version | `20260813120000` |
| Migration 29 ledger row count | 1 |
| Final ledger range | Exactly migrations 1-29 |

The schema/RLS cutover and ledger synchronization were separate operations:
the SQL Editor apply changed the reviewed RLS policies, while the later repair
added only the missing migration-history metadata for version
`20260813120000`.

## Evidence and reviewed artifacts

- [Pre-repair production ledger snapshot](evidence/production_20260903/ledger-pre-repair.csv)
- [Post-repair production ledger snapshot for recovery 1-28](evidence/production_20260903/ledger-post-repair.csv)
- [Final 1-29 ledger result](evidence/production_20260903/ledger-final-29.md)
- [Production pre-cutover verification SQL](../preflight/20260813120000_production_precutover.sql)
- [Production post-apply verification SQL](../preflight/20260813120000_production_postapply.sql)
- [SQL Editor metadata-only ledger repair SQL](../preflight/20260813120000_sql_editor_ledger_repair.sql)
- [Disposable candidate qualification attestation](HOSTED_DISPOSABLE_MIGRATION_29_CANDIDATE_QUALIFICATION.md)
- [Applied migration file](../migrations/20260813120000_harden_global_content_rls.sql)

## Closure controls

- Do not execute migration `20260813120000` again.
- Do not run a compensating `migration repair` for this version unless a new,
  separately approved incident investigation proves the ledger is incorrect.
- Do not use `db push` or `migration up` to attempt to complete Phase 1B; it is
  already complete.
- Future database changes must use a new migration version and a new review and
  rollout cycle.

## Remaining blockers

There are **no open blockers within the approved Phase 1B scope**. Deferred
hardening ideas documented elsewhere are separate future work and do not change
this completion verdict.

