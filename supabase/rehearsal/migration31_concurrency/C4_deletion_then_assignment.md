# C4 — target deletion → assignment

Disposable only: `wawvjwniavdmnzyozlbj`. DBeaver Manual commit mode.

Source `c1310000-c104-4000-8000-000000000001`; target
`c1310000-c104-4000-8000-000000000002`; trainer marker
`c1310000-0000-4000-8000-000000000099`.

## SETUP — B

```sql
ROLLBACK;
DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.exercise_library
    WHERE id::text LIKE 'c1310000-c104-%'
  ) THEN
    RAISE EXCEPTION 'C4 fixture collision; STOP';
  END IF;
END
$guard$;
INSERT INTO public.exercise_library
  (id, trainer_id, name, is_custom, is_archived, similar_exercise_id)
VALUES
  ('c1310000-c104-4000-8000-000000000002', NULL,
   'M31 concurrency C4 canonical target', false, false, NULL),
  ('c1310000-c104-4000-8000-000000000001',
   'c1310000-0000-4000-8000-000000000099',
   'M31 concurrency C4 custom source', true, false, NULL);
COMMIT;
SELECT id, trainer_id, is_custom, similar_exercise_id
FROM public.exercise_library
WHERE id::text LIKE 'c1310000-c104-%'
ORDER BY id;
```

Require two rows and NULL source reference.

## B — delete target first; leave transaction open

```sql
ROLLBACK;
SET LOCAL statement_timeout = '30s';
SELECT pg_backend_pid() AS pid_b, clock_timestamp() AS started_at;
DELETE FROM public.exercise_library
WHERE id = 'c1310000-c104-4000-8000-000000000002'
RETURNING id;
SELECT pg_backend_pid() AS pid_b, txid_current_if_assigned() AS transaction_id,
       clock_timestamp() AS lock_held_at;
```

Require one deleted row inside B and stable PID B. **Do not commit.**

## A — conflicting assignment; run UPDATE by itself

```sql
ROLLBACK;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '20s';
SELECT pg_backend_pid() AS pid_a, clock_timestamp() AS started_at;
```

Execute only:

```sql
UPDATE public.exercise_library
SET similar_exercise_id = 'c1310000-c104-4000-8000-000000000002'
WHERE id = 'c1310000-c104-4000-8000-000000000001'
RETURNING id, similar_exercise_id;
```

Require visible wait then SQLSTATE `55P03`. B may observe A with
`01_observe_peer_wait.sql`. `40P01` is not accepted in C4; immediate UPDATE
success is FAIL. Then in A:

```sql
ROLLBACK;
```

## B — commit deletion

```sql
COMMIT;
SELECT pg_backend_pid() AS pid_b, clock_timestamp() AS committed_at;
```

## A — retry assignment

```sql
SET LOCAL statement_timeout = '20s';
```

Execute the assignment UPDATE alone. Require `23514` and the exact generic
integrity message without UUID/owner/trainer disclosure. Then:

```sql
ROLLBACK;
```

## VERIFY — read only

```sql
SELECT
  source.similar_exercise_id IS NULL AS source_unlinked,
  NOT EXISTS (
    SELECT 1 FROM public.exercise_library
    WHERE id = 'c1310000-c104-4000-8000-000000000002'
  ) AS target_absent,
  (source.similar_exercise_id IS NULL
   AND NOT EXISTS (
     SELECT 1 FROM public.exercise_library
     WHERE id = 'c1310000-c104-4000-8000-000000000002'
   )) AS passed
FROM public.exercise_library AS source
WHERE source.id = 'c1310000-c104-4000-8000-000000000001';
```

Require one row/all true, then `ROLLBACK;`.

## CLEANUP — B

```sql
DELETE FROM public.exercise_library
WHERE id = 'c1310000-c104-4000-8000-000000000001';
COMMIT;
SELECT count(*)::bigint AS c4_residue
FROM public.exercise_library
WHERE id::text LIKE 'c1310000-c104-%';
```

Require `c4_residue = 0`, then `ROLLBACK;`.

