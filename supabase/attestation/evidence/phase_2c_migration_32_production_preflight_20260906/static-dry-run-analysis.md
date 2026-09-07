# Migration 32 static dry-run analysis

Candidate: `supabase/migrations/20260906120000_transactional_workout_mutations.sql`

Frozen SHA-256: `5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084`

Observed statement scope from the frozen repository file:

1. Precondition `DO` block: catalog and prerequisite assertions.
2. Create `public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)`.
3. Create `public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)`.
4. Create `public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])`.
5. Revoke all privileges on those exact signatures from `PUBLIC` and `anon`.
6. Grant `EXECUTE` on those exact signatures to `authenticated`.
7. Comment on those exact functions.
8. Postcondition `DO` block: factual function/security/ACL assertions.

The function bodies contain transactional workout mutations for runtime invocation, but the migration does not invoke them. Applying the candidate therefore performs no workout/client/exercise/set data mutation.

No `ALTER TABLE`, `CREATE/DROP TRIGGER`, `CREATE EXTENSION`, table/index change, data rewrite, ledger DML, or destructive `DROP` is present.

Risk classification:

- Catalog locking for function creation and ACL/comment updates: expected, brief, low risk.
- Application-table blocking or rewrite: not expected from the migration body.
- Name/signature collision: blocking precondition; production verifier requires all three namespaces to be absent.
- Security-definer ownership/search path/ACL mismatch: blocking precondition/postcondition.
- Irreversible step: none identified when executed inside one explicit transaction.
- Automatic rollback by dropping functions after a committed failure: not authorized; requires separate dependency/traffic review.

This is static analysis, not evidence of a production apply or production runtime result.
