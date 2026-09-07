# Migration 31 disposable qualification blocked before remote access

Date: `2026-09-05`  
Intended disposable: `DELETE-ME-CoachFlow-Rehearsal`  
Intended ref: `wawvjwniavdmnzyozlbj`  
Forbidden production ref: `hcmkxgdavtxeeekvucis`

## Frozen local gate

All supplied hashes matched before any attempted remote access:

| Artifact | SHA-256 |
| --- | --- |
| Migration 31 candidate | `ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e` |
| pgTAP suite | `48a199afb720f173ecabcdfd09b684fd5749d5d18cb9a49a75ba4222a0b9c615` |
| Atomic rehearsal bundle | `31f559334fe87814a715e53e8a046592d302e6ff6cb30a2f054e4e5e2a9b852b` |
| Preapply checkpoints | `dabae3eb6ae73c4115694a5220c92be963817d25744b08cfc53bf5a0e903a927` |
| Post-apply verifier | `73edb924d9625628873fe8f78079df3729b0d63a8a575b8896fec7ef057b96e1` |
| Migration 29 | `c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d` |
| Migration 30 | `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91` |

## Blocking safety condition

The workspace's local Supabase link metadata resolves to the forbidden
production ref `hcmkxgdavtxeeekvucis`. No environment variable names provide an
explicit disposable database connection, no saved workspace artifact contains
a confirmed disposable Session Pooler endpoint, and no callable Supabase
connector is available in this session.

The local CLI could not even display offline help in the sandbox because it
attempted to write its telemetry file outside the workspace. It was not allowed
to make any remote request and was never given a database URL or project ref.

Consequently, there is no command whose effective database target can be
proven to be `wawvjwniavdmnzyozlbj`. The runbook's target-identity gate requires
STOP before remote inspection or SQL.

## Operations not performed

- no Supabase API, Dashboard, database, or SQL connection;
- no disposable read or write;
- no production read or write;
- no preapply SQL, migration apply, post-apply verifier, pgTAP, or concurrency
  scenario;
- no migration-ledger operation;
- no modification to migrations 1–31 or frozen qualification artifacts.

## Verdict

**NOT QUALIFIED — BLOCKED BEFORE REMOTE ACCESS.**

Qualification may resume only with an explicit connection route whose hostname
and username are independently confirmed for `wawvjwniavdmnzyozlbj`, or with
operator-captured results from the SQL Editor visibly scoped to that disposable
project. Do not provide or persist the database password in evidence.
