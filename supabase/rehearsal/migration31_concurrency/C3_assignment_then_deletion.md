# C3 — assignment → target deletion

Disposable only: `wawvjwniavdmnzyozlbj`. DBeaver Manual commit mode.

Source `c1310000-c103-4000-8000-000000000001`; target
`c1310000-c103-4000-8000-000000000002`; trainer marker
`c1310000-0000-4000-8000-000000000099`.

## SETUP — A

```sql
ROLLBACK;
DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.exercise_library
    WHERE id::text LIKE 'c1310000-c103-%'
  ) THEN
    RAISE EXCEPTION 'C3 fixture collision; STOP';
  END IF;
END
$guard$;
INSERT INTO public.exercise_library
  (id, trainer_id, name, is_custom, is_archived, similar_exercise_id)
VALUES
  ('c1310000-c103-4000-8000-000000000002', NULL,
   'M31 concurrency C3 canonical target', false, false, NULL),
  ('c1310000-c103-4000-8000-000000000001',
   'c1310000-0000-4000-8000-000000000099',
   'M31 concurrency C3 custom source', true, false, NULL);
COMMIT;
SELECT id, trainer_id, is_custom, similar_exercise_id
FROM public.exercise_library
WHERE id::text LIKE 'c1310000-c103-%'
ORDER BY id;
```

Require two rows and NULL source reference.

## A — assignment first; leave transaction open

```sql
ROLLBACK;
SET LOCAL statement_timeout = '30s';
SELECT pg_backend_pid() AS pid_a, clock_timestamp() AS started_at;
UPDATE public.exercise_library
SET similar_exercise_id = 'c1310000-c103-4000-8000-000000000002'
WHERE id = 'c1310000-c103-4000-8000-000000000001'
RETURNING id, similar_exercise_id;
SELECT pg_backend_pid() AS pid_a, txid_current_if_assigned() AS transaction_id,
       clock_timestamp() AS locks_held_at;
```

Require one row and stable PID A. **Do not commit.**

## B — conflicting deletion; run DELETE by itself

```sql
ROLLBACK;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '20s';
SELECT pg_backend_pid() AS pid_b, clock_timestamp() AS started_at;
```

Execute only:

```sql
DELETE FROM public.exercise_library
WHERE id = 'c1310000-c103-4000-8000-000000000002'
RETURNING id;
```

Require visible wait followed by `55P03`. `40P01` is also acceptable, but only
in C3. A may observe B's PID with `01_observe_peer_wait.sql`. Immediate DELETE
success is FAIL. After either accepted error:

```sql
ROLLBACK;
```

## A — commit assignment

```sql
COMMIT;
SELECT pg_backend_pid() AS pid_a, clock_timestamp() AS committed_at;
```

## B — mandatory deletion retry

```sql
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '20s';
DELETE FROM public.exercise_library
WHERE id = 'c1310000-c103-4000-8000-000000000002'
RETURNING id;
COMMIT;
```

Require one deleted target and successful COMMIT.

## VERIFY — read only

```sql
SELECT
  source.similar_exercise_id IS NULL AS fk_set_null_applied,
  NOT EXISTS (
    SELECT 1 FROM public.exercise_library
    WHERE id = 'c1310000-c103-4000-8000-000000000002'
  ) AS target_deleted,
  (source.similar_exercise_id IS NULL
   AND NOT EXISTS (
     SELECT 1 FROM public.exercise_library
     WHERE id = 'c1310000-c103-4000-8000-000000000002'
   )) AS passed
FROM public.exercise_library AS source
WHERE source.id = 'c1310000-c103-4000-8000-000000000001';
```

Require one row/all true, then `ROLLBACK;`.

## CLEANUP — A

```sql
DELETE FROM public.exercise_library
WHERE id = 'c1310000-c103-4000-8000-000000000001';
COMMIT;
SELECT count(*)::bigint AS c3_residue
FROM public.exercise_library
WHERE id::text LIKE 'c1310000-c103-%';
```

Require `c3_residue = 0`, then `ROLLBACK;`.

