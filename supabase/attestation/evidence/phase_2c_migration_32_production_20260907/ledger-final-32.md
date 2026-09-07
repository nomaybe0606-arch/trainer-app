# Production final migration-ledger result for Migration 32

Recorded date: `2026-09-07`  
Production ref: `hcmkxgdavtxeeekvucis`  
Migration synchronized: `20260906120000`

| Check | Confirmed result |
| --- | ---: |
| `ledger_count` | `32` |
| `first_version` | `20260526000000` |
| `last_version` | `20260906120000` |
| `migration_32_count` | `1` |
| Exact expected versions | migrations 1–32 |
| Exact M32 metadata | name `transactional_workout_mutations`; empty `statements` array |
| Final post-ledger checkpoints | 6/6 PASS |
| Every checkpoint `invalid_count` | `0` |
| Every checkpoint `passed` | `true` |
| Every checkpoint `final_go` | `true` |

The guarded metadata-only operation inserted only version `20260906120000`.
It did not rerun Migration 32 or modify another ledger row. Migration 32 must
not be applied or recorded again without a separately reviewed incident
process.
