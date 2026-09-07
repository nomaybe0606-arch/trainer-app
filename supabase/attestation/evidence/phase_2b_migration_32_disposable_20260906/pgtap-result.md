# Migration 32 disposable pgTAP result

- Target: disposable `wawvjwniavdmnzyozlbj`
- Production touched: NO
- Test file: `supabase/tests/database/transactional_workout_mutations.test.sql`
- Test file SHA-256: `950eaec672c873011ab87d6bd5170637a25b59a29fd6fd5ac19df8f29585a839`
- Observed plan: `1..29`
- Observed result: 29 `ok`, 0 `not ok`
- Transaction outcome: explicit `ROLLBACK`

The observed assertions covered aggregate create, child/set creation, foreign
client and exercise rejection, injected save rollback, reschedule and merge,
populated-target rejection, injected merge rollback, replacement ordering,
safe replacement retry, injected replacement rollback, and foreign-trainer
rejection.

Final observed line: `ok 29 - foreign trainer cannot replace A sets`.
