# Migration 31 pgTAP evidence history

Disposable project: `DELETE-ME-CoachFlow-Rehearsal`  
Disposable ref: `wawvjwniavdmnzyozlbj`

## Candidate and assertions

- Migration 31 candidate SHA-256 remains
  `ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e`.
- Original 44-assertion suite SHA-256 remains
  `48a199afb720f173ecabcdfd09b684fd5749d5d18cb9a49a75ba4222a0b9c615`.
- Neither candidate semantics nor any of the 44 assertion calls changed.

## Attempt history

1. The first ordinary SQL Editor run exposed the final line `ok 44`, but the
   complete TAP output was not retained. It proves assertion 44 passed, not
   that all 44 assertions passed.
2. The first evidence-safe harness, SHA-256
   `d3464143f8af96fe4a5692e0ca2c4af373f204f930a116cbec6e6fe41d046459`,
   failed before aggregate evidence with SQLSTATE `42501`: after the source
   suite changed current role to `authenticated`, the wrapper's capture INSERT
   lacked privilege on the session owner's temporary TAP-output table. This was
   an evidence-harness defect, not a candidate or assertion failure.
3. The corrected harness, SHA-256
   `bedbfe72ac6f792c78fc134ddc2a6993907bca31057aa9d20668fdf833c177f5`,
   grants only `INSERT` on that transaction-local temp table to `authenticated`
   and `anon`, uses no identity sequence, and executes `RESET ROLE` before
   `finish()` and aggregation. The grant and temp object are removed by the
   final `ROLLBACK`; no persistent schema/application ACL is changed.

The corrected harness requires a complete manual rerun. No 44/44 runtime
verdict is recorded until its single aggregate row is saved.
