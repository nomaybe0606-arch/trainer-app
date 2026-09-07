# C1 — assignment → target reclassification

Disposable only: `wawvjwniavdmnzyozlbj`. Use DBeaver connections A and B in
Manual commit mode. Execute only the block currently named by the procedure.

Source `c1310000-c101-4000-8000-000000000001`; target
`c1310000-c101-4000-8000-000000000002`; trainer marker
`c1310000-0000-4000-8000-000000000099`.

## SETUP — A

```sql
ROLLBACK;
DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.exercise_library
    WHERE id::text LIKE 'c1310000-c101-%'
  ) THEN
    RAISE EXCEPTION 'C1 fixture collision; STOP';
  END IF;
END
$guard$;
INSERT INTO public.exercise_library
  (id, trainer_id, name, is_custom, is_archived, similar_exercise_id)
VALUES
  ('c1310000-c101-4000-8000-000000000002', NULL,
   'M31 concurrency C1 canonical target', false, false, NULL),
  ('c1310000-c101-4000-8000-000000000001',
   'c1310000-0000-4000-8000-000000000099',
   'M31 concurrency C1 custom source', true, false, NULL);
COMMIT;
SELECT id, trainer_id, is_custom, similar_exercise_id
FROM public.exercise_library
WHERE id::text LIKE 'c1310000-c101-%'
ORDER BY id;
```

Require exactly two rows and a NULL source reference.

## A — assignment first; leave transaction open

```sql
ROLLBACK;
SET LOCAL statement_timeout = '30s';
SELECT pg_backend_pid() AS pid_a, clock_timestamp() AS started_at;
UPDATE public.exercise_library
SET similar_exercise_id = 'c1310000-c101-4000-8000-000000000002'
WHERE id = 'c1310000-c101-4000-8000-000000000001'
RETURNING id, similar_exercise_id;
SELECT pg_backend_pid() AS pid_a, txid_current_if_assigned() AS transaction_id,
       clock_timestamp() AS locks_held_at;
```

Require one updated source and the original PID A. **Do not commit.**

## B — conflicting reclassification; run UPDATE by itself

Prepare B:

```sql
ROLLBACK;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '20s';
SELECT pg_backend_pid() AS pid_b, clock_timestamp() AS started_at;
```

Now execute only this statement. It must visibly wait and then fail:

```sql
UPDATE public.exercise_library
SET trainer_id = 'c1310000-0000-4000-8000-000000000099',
    is_custom = true
WHERE id = 'c1310000-c101-4000-8000-000000000002'
RETURNING id;
```

Require SQLSTATE `55P03`. While it waits, A may run
`01_observe_peer_wait.sql` with B's PID. Immediate success is FAIL. After the
error, run in B:

```sql
ROLLBACK;
```

## A — commit assignment

```sql
COMMIT;
SELECT pg_backend_pid() AS pid_a, clock_timestamp() AS committed_at;
```

PID A must be unchanged.

## B — retry reclassification

```sql
SET LOCAL statement_timeout = '20s';
```

Execute the same reclassification UPDATE by itself. Require SQLSTATE `23514`
and exact message `Similar exercise relationship violates canonical target
integrity`, with no UUID/owner/trainer disclosure. Then:

```sql
ROLLBACK;
```

## VERIFY — either connection, read only

```sql
SELECT
  source.similar_exercise_id = target.id AS reference_preserved,
  target.trainer_id IS NULL AND target.is_custom = false AS target_canonical,
  source.trainer_id IS NOT NULL AND source.is_custom = true AS source_custom,
  (source.similar_exercise_id = target.id
   AND target.trainer_id IS NULL AND target.is_custom = false) AS passed
FROM public.exercise_library AS source
JOIN public.exercise_library AS target
  ON target.id = 'c1310000-c101-4000-8000-000000000002'
WHERE source.id = 'c1310000-c101-4000-8000-000000000001';
```

Require one row and all booleans true. Then `ROLLBACK;` the read transaction.

## CLEANUP — A

```sql
DELETE FROM public.exercise_library
WHERE id = 'c1310000-c101-4000-8000-000000000001';
DELETE FROM public.exercise_library
WHERE id = 'c1310000-c101-4000-8000-000000000002';
COMMIT;
SELECT count(*)::bigint AS c1_residue
FROM public.exercise_library
WHERE id::text LIKE 'c1310000-c101-%';
```

Require `c1_residue = 0`; then `ROLLBACK;` the residue SELECT transaction.

