# Migration 31 DBeaver two-session concurrency package

Status: **prepared, not executed**. This package is only for disposable project
`DELETE-ME-CoachFlow-Rehearsal`, ref `wawvjwniavdmnzyozlbj`. Never associate
these editors or files with production ref `hcmkxgdavtxeeekvucis`.

No password belongs in these files. In DBeaver, leave **Save password** off and
enter it only in DBeaver's connection prompt.

## 1. Create two genuinely independent connections

Create two separate PostgreSQL data-source definitions, not merely two tabs:

- `M31-DISPOSABLE-A`
- `M31-DISPOSABLE-B`

Both must use the same non-secret metadata copied from the disposable
Dashboard Connect panel. Allowed routes are:

- Direct connection, port `5432`; the host must identify
  `wawvjwniavdmnzyozlbj`.
- Session pooler, port `5432`; the username must identify
  `wawvjwniavdmnzyozlbj`.

Transaction pooler and port `6543` are forbidden. Test Connection is allowed
only after the displayed host, port, database, and username are rechecked
against the disposable Dashboard.

For both A and B configure:

1. **Edit Connection → SQL Editor → Open separate connection for each editor:
   Always**.
2. **Edit Connection → Initialization → Transactions → Manual commit**.
3. Disable **Return to auto-commit on transaction end**.
4. Disable **Automatically end long idle transactions**.
5. In SQL execution preferences, disable **Invalidate connection before
   execute**; it must not reconnect before each statement.
6. Use isolation level **Read committed**.
7. Keep **Save password** disabled.

Open exactly one SQL Editor bound to A and one bound to B. Confirm the active
data-source name in each editor. Do not change the active datasource during the
run. Execute only the currently selected statement/block with `Ctrl+Enter`; do
not execute an entire scenario document.

Manual commit mode intentionally leaves DML pending until the operator runs
`COMMIT` or `ROLLBACK`. Because DBeaver/PostgreSQL begins the transaction when
the first statement executes in this mode, the blocks do not issue redundant
SQL `BEGIN` commands.

## 2. Identity and stable-PID gate

In editor A, open and execute `00_identity_A.sql`. Execute its identity SELECT
again. In editor B, do the same with `00_identity_B.sql`.

Require:

- connection metadata matches the disposable Dashboard;
- PID A is stable across repeated A statements;
- PID B is stable across repeated B statements;
- PID A differs from PID B;
- the application names end in A and B respectively.

Run `ROLLBACK;` in both editors after this read-only check. Repeat the identity
SELECT before every scenario. A changed PID is STOP because open-transaction
continuity can no longer be proven.

SQL cannot reliably expose a canonical Supabase project-ref value. Target
identity is therefore established by the two DBeaver connection definitions,
their host/username metadata, the visible active datasource, and the saved
identity/PID results together.

## 3. Frozen execution order

Execute fully and in order:

1. `C1_assignment_then_reclassification.md`
2. `C2_reclassification_then_assignment.md`
3. `C3_assignment_then_deletion.md`
4. `C4_deletion_then_assignment.md`

Each document contains copy/paste-ready blocks labelled by connection. A
statement expected to error must be executed by itself. Record DBeaver's error
text and SQLSTATE, then execute the specified `ROLLBACK` separately.

While a peer statement waits, the non-blocked editor may run
`01_observe_peer_wait.sql` after replacing both `12345` literals with the peer
PID. The query uses only `pg_stat_activity`, `pg_locks`,
`pg_blocking_pids()`, and the current backend PID. Do not add catalog grants if
some diagnostic fields are hidden; the timeout/timestamps remain the mandatory
blocking evidence.

## 4. Expected matrix and STOP rules

| Scenario | Conflicting operation | Required first evidence | Required retry |
| --- | --- | --- | --- |
| C1 | reclassification after open assignment | wait, then `55P03` | after A COMMIT: `23514` |
| C2 | assignment after open reclassification | wait, then `55P03` | after B COMMIT: `23514` |
| C3 | deletion after open assignment | wait, then `55P03`; `40P01` allowed only here | after A COMMIT: DELETE succeeds, FK sets NULL |
| C4 | assignment after open deletion | wait, then `55P03` | after B COMMIT: `23514` |

Every `23514` server message must be exactly
`Similar exercise relationship violates canonical target integrity` and must
not disclose a supplied UUID, owner, or trainer. UUIDs in the SQL text itself
are expected; inspect the server error message separately.

An unexpected success, SQLSTATE, PID change, reconnect, auto-commit, ambiguous
transaction state, or residue is FAIL/STOP. On STOP, run `ROLLBACK;` in both
editors, do not improvise or retry, and preserve the transcripts. `40P01` is
acceptable only for C3 and only when its mandatory retry and final invariant
both pass.

## 5. Final gates

After all four per-scenario cleanups, execute
`99_final_residue_and_invariant.sql`. Require:

- `exercise_fixture_residue = 0`
- `auth_fixture_residue = 0`
- `invalid_similarity_count = 0`
- `passed = true`

Then execute the existing read-only verifier:

`supabase/preflight/20260904130000_similar_exercise_postapply.sql`

Require 6/6 PASS, including migration-29 and migration-30 regression
checkpoints, and require the data fingerprint to equal the saved
pre-concurrency post-apply fingerprint.

This package performs no ledger operation and authorizes no production work.
Migration 31 remains not qualified until all evidence is captured.

