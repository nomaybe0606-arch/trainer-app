# CoachFlow Phase 1C migration 30 production rollout attestation

Status: **COMPLETE**  
Production project: `coachFlow`  
Production project ref: `hcmkxgdavtxeeekvucis`  
Migration version: `20260904120000`  
Migration: `supabase/migrations/20260904120000_harden_workout_cross_reference_integrity.sql`  
Frozen migration SHA-256: `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91`

## Final verdict

Migration 30 was successfully applied once to production through the Supabase
SQL Editor, factually verified, and then synchronized separately with the
migration ledger through the guarded metadata-only repair. The final read-only
verification passed all seven checkpoints and confirmed an exact migration
ledger spanning migrations 1-30, with one row for version `20260904120000`.

**PHASE 1C MIGRATION 30 PRODUCTION ROLLOUT: COMPLETE.**

Migration 30 must not be reapplied. This completion verdict is limited to the
approved migration-30 scope; the deferred
`exercise_library.similar_exercise_id` target remains separate future work.

## Rollout chain

| Stage | Result | Recorded outcome |
| --- | --- | --- |
| Qualification | PASS | Disposable atomic apply PASS; hosted checkpoints 4/4 PASS; corrected pgTAP 56/56 PASS |
| Production read-only preflight | PASS / GO | 7/7 checkpoints PASS; no blockers; ledger exact 1-29 with migration 30 absent |
| PRE-CUTOVER | PASS | Frozen migration and cutover package verified |
| APPLY | PASS | Manual SQL Editor apply returned `Success. No rows returned.` |
| Post-apply factual verification | PASS | 7/7 checkpoints PASS; factual migration-30 state present while ledger remained exact 1-29 |
| Metadata-only ledger repair | PASS | One guarded ledger row added for `20260904120000` after factual verification |
| Post-ledger verification | PASS | 7/7 checkpoints PASS; factual state preserved and ledger exact 1-30 |
| COMPLETE | PASS | Production factually migrated and ledger synchronized through migration 30 |

The APPLY and ledger repair were intentionally separate operations. The APPLY
changed only the reviewed RLS policy state. The later repair changed only the
migration-history metadata after the factual verifier passed.

## Qualification history

The initial runtime pgTAP run completed with 50 of 56 assertions passing. Its
six failures were caused by an incorrect use of the pgTAP
`throws_ok(text, text)` overload in the test harness for missing and NULL target
cases. This was a test-harness defect, not a migration-candidate failure.

Only those six test assertions were corrected to the explicit SQLSTATE form.
Migration 30 was not changed between runs. The corrected suite SHA-256 was
`8287653c91f7e16a0aef2df2af748c6fac7eb7cdc416edcc20148db85fdeda5b`,
and its evidence-safe disposable SQL Editor result confirmed:

```text
planned_assertions = 56
passed_assertions = 56
failed_assertions = 0
not_ok_assertions = 0
diagnostics_count = 0
passed = true
diagnostics = []
```

## Production outcome

- Production read-only preflight: 7/7 PASS.
- Production post-apply factual verification: 7/7 PASS.
- Final post-ledger verification: 7/7 PASS.
- Final ledger count: 30.
- First ledger version: `20260526000000`.
- Last ledger version: `20260904120000`.
- Migration 30 ledger row count: 1.
- Final ledger set: exactly migrations 1-30.
- Cross-reference invalid, missing, foreign, and noncanonical counts covered by
  the four migration-30 gates: zero.
- Migration 29 WTE references: 169 valid / 0 invalid.
- Migration 29 policy and reference invariants: preserved.
- Four affected FKs: valid; delete actions unchanged.
- Migration-30 policy catalog: exact twelve command-specific policies; the
  three superseded broad policies are absent.
- Unexpected application-data rewrites: none.
- Production blockers: none within the approved migration-30 scope.

## Frozen cutover package

| Artifact | SHA-256 |
| --- | --- |
| [Canonical migration](../migrations/20260904120000_harden_workout_cross_reference_integrity.sql) | `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91` |
| [SQL Editor apply package](../cutover/20260904120000_production_apply.sql) | `41cc5f3e0cf314d84c4a96d36a21c081653680c1b6e65ecc3400f4f510dd6152` |
| [Post-apply verifier before ledger repair](../cutover/20260904120000_production_postapply_before_ledger.sql) | `73f3c8a6394d7ed3aae0fb291e6eb48117a3f1c0f25c8768c7da83e371e1dc82` |
| [Metadata-only ledger repair](../cutover/20260904120000_metadata_only_ledger_repair.sql) | `b584b333d7e5f99c951cff1186c906ee3f5c84b997c9605a51490dd74f716c60` |
| [Post-ledger verifier](../cutover/20260904120000_production_post_ledger_verification.sql) | `ed41b51a587bbb9a42373f7b9e6eec5985b5840ed214edd4a93e6e18c3034417` |
| [Production cutover runbook](../cutover/20260904120000_PRODUCTION_CUTOVER_RUNBOOK.md) | `837836bbdb0e68fe4d1ea17e5e1683f1a88cbd9a2d45f73e3f0ceaedd89867a9` |

The approved production preflight evidence SHA-256 is
`95ae5500f384426499948c167a91886c7912bacce3495ce4a2205073fd1a5ad8`.

## Evidence and reviewed artifacts

- [Production rollout evidence index](evidence/phase_1c_migration_30_production_20260904/README.md)
- [Operator-confirmed cutover result](evidence/phase_1c_migration_30_production_20260904/production-cutover-result.md)
- [Final migration-ledger result](evidence/phase_1c_migration_30_production_20260904/ledger-final-30.md)
- [Disposable qualification attestation](PHASE_1C_MIGRATION_30_CANDIDATE_QUALIFICATION.md)
- [Disposable qualification result](evidence/phase_1c_migration_30_disposable_20260904/qualification-result.md)
- [Corrected pgTAP SQL Editor result](evidence/phase_1c_migration_30_disposable_20260904/corrected-pgtap-sql-editor-result.md)
- [Production preflight evidence](evidence/phase_1c_migration_30_production_preflight_20260904/preflight-result.json)
- [Production preflight SQL](../preflight/20260904120000_cross_reference_integrity.sql)
- [Production cutover runbook](../cutover/20260904120000_PRODUCTION_CUTOVER_RUNBOOK.md)

## Closure controls

- Do not execute migration `20260904120000` again through SQL Editor, `db
  push`, `migration up`, or any other migration runner.
- Do not run `migration repair`, ledger DML, or another metadata repair for this
  version unless a new, separately approved incident investigation establishes
  that the recorded ledger state is wrong.
- Do not modify migrations 29 or 30 after production application.
- Any schema/RLS change requires a new reviewed migration and rollout cycle.

## Deferred Phase 1C scope

`exercise_library.similar_exercise_id` was deliberately excluded from migration
30. Its ownership, lifecycle, history, and enforcement design still require a
separate read-only investigation and decision before any possible migration 31.
Therefore this attestation does not claim that every cross-reference hardening
target in the project is complete.

There are no open blockers for the completed migration-30 rollout itself.

