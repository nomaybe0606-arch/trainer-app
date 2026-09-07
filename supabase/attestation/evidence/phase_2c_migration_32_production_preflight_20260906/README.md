# Phase 2C — Migration 32 production preflight evidence

Status: **COMPLETE — 9/9 PASS / GO**  
Recorded date: `2026-09-07`  
Production project: `coachFlow` (`hcmkxgdavtxeeekvucis`)

The corrected read-only production preflight returned exactly nine rows. Every
row reported `invalid_count=0`, `passed=true`, and `preflight_go=true`.

## Frozen migration integrity

| Migration | SHA-256 | Result |
| --- | --- | --- |
| 29 | `c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d` | MATCH |
| 30 | `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91` | MATCH |
| 31 | `ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e` | MATCH |
| 32 | `5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084` | MATCH |

Corrected preflight verifier SHA-256:
`ba810b512c47a6c1cd651d02d2bd6bc750f309b510f66bb792a05972d237b09e`.

## Deferred non-blocking finding

Six legacy negative `workout_exercises.order_index` rows remain visible across
two completed historical workouts. Their values are `-4..-1` and `-2..-1`,
outside Migration 32's transactional sentinel range (`<= -1000001`). All
duplicate exercise order, duplicate set order, invalid set-number, active
schedule collision, ownership/reference, schema/FK/RLS, Migration 29–31
regression, and Migration 32 namespace checks passed.

Classification: **WARN / NON-BLOCKING**. Cleanup is deferred; no production
data was changed by the preflight or its diagnostic work.

## Qualification basis

- Disposable Migration 32 qualification: PASS.
- pgTAP: 29/29 PASS.
- Hosted RPC qualification: 20/20 PASS.
- Disposable final verifier: 5/5 PASS.
- Disposable fixture/test-trigger residue: zero.

The completed production rollout is recorded in
[`../phase_2c_migration_32_production_20260907/README.md`](../phase_2c_migration_32_production_20260907/README.md).
