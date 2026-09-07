# Phase 1C migration 30 disposable qualification evidence

Date: 2026-09-04  
Target project: `DELETE-ME-CoachFlow-Rehearsal`  
Target ref: `wawvjwniavdmnzyozlbj`  
Forbidden production ref: `hcmkxgdavtxeeekvucis`  
Outcome: **STOPPED BEFORE APPLY — NOT QUALIFIED**

No password, database URL, access token, user data, or auth identity is stored
in this evidence.

## Frozen artifact verification

| Artifact | SHA-256 |
| --- | --- |
| `supabase/migrations/20260904120000_harden_workout_cross_reference_integrity.sql` | `5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91` |
| `supabase/rehearsal/hosted_apply_30_candidate.sql` | `81895efcd9e7c2ba4ac14aafdcee9f32c06256cd72ba3af8244328665dc8361b` |
| `supabase/rehearsal/hosted_candidate_30_checkpoints.sql` | `40fa8274ada1461685c562290f5aa702a1b2eeef09288d032aefc9e42b13d3e9` |
| `supabase/tests/database/rls_workout_cross_references.test.sql` | `985a702014d5c2590fbc0b91bddd5a31d37da35432da982fb9b4d0dbc6d2fb4b` |

The migration hash exactly matched the pinned value. The generated hosted
bundle embedded the exact candidate, named the expected candidate file, carried
the expected SHA-256, and contained no production or disposable project ref.
Connection targeting therefore remained an external explicit safety gate.

## Explicit target and read-only prerequisite probe

The only remote commands used `supabase db query --linked --project-ref
wawvjwniavdmnzyozlbj`. The explicit disposable ref was present in every remote
command. No command used the locally linked project implicitly, and no command
targeted production.

The first strictly read-only probe returned:

```text
current_database = postgres
current_user = postgres
auth_user_count = 1
ledger_absent = false
```

The follow-up strictly read-only catalog probe returned:

```text
ledger_relation = supabase_migrations.schema_migrations
ledger_count = 28
first_version = 20260526000000
last_version = 20260812120000
migration_30_present = false
public_policy_count = 24
pre_migration_30_target_policy_count = 3
```

The exact-state probe returned:

```text
exactly_migrations_1_to_28 = true
migration_29_ledger_present = false
migration_29_expected_policy_count = 12
migration_30_candidate_policy_count = 0
```

## Blocking guard mismatch

`hosted_apply_30_candidate.sql` requires all of the following before it reaches
the candidate SQL:

- a physically absent `supabase_migrations.schema_migrations` relation;
- exactly one synthetic auth user;
- the exact migration 29 twelve-policy matrix;
- exactly the three legacy pre-migration-30 target policies.

The specified disposable target satisfied the auth and policy prerequisites,
but failed the physical-ledger prerequisite: the relation exists and contains
exactly migrations 1–28. The package instructions explicitly require stopping
on any guard mismatch and prohibit repairing the target in place.

Consequently:

- atomic candidate apply: **NOT RUN**;
- hosted checkpoints: **NOT RUN**;
- runtime pgTAP (`1..56`): **NOT RUN**;
- post-apply data/policy/FK invariants: **NOT RUN**;
- migration 30 candidate policies after probing: `0`;
- database writes performed by this qualification attempt: **none**.

No reset, ledger mutation, migration repair, prerequisite apply, candidate
apply, checkpoint fixture, or TAP fixture was executed. Production was not
connected to or changed.

## Verdict

**NOT QUALIFIED / NO-GO for production preflight.**

The blocker is target-state mismatch, not a candidate or test failure. Resume
qualification only on a disposable target that already matches the documented
physical-ledger-absent baseline. Do not edit the frozen candidate or tests to
accommodate this target.
