# C2 — target reclassification → assignment

Disposable only: `wawvjwniavdmnzyozlbj`. DBeaver Manual commit mode.

Source `c1310000-c102-4000-8000-000000000001`; target
`c1310000-c102-4000-8000-000000000002`; trainer marker
`c1310000-0000-4000-8000-000000000099`.

## SETUP — B

```sql
ROLLBACK;
DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.exercise_library
    WHERE id::text LIKE 'c1310000-c102-%'
  ) THEN
    RAISE EXCEPTION 'C2 fixture collision; STOP';
  END IF;
END
$guard$;
INSERT INTO public.exercise_library
  (id, trainer_id, name, is_custom, is_archived, similar_exercise_id)
VALUES
  ('c1310000-c102-4000-8000-000000000002', NULL,
   'M31 concurrency C2 canonical target', false, false, NULL),
  ('c1310000-c102-4000-8000-000000000001',
   'c1310000-0000-4000-8000-000000000099',
   'M31 concurrency C2 custom source', true, false, NULL);
COMMIT;
SELECT id, trainer_id, is_custom, similar_exercise_id
FROM public.exercise_library
WHERE id::text LIKE 'c1310000-c102-%'
ORDER BY id;
```

Require two rows and a NULL source reference.

## B — reclassify target first; leave transaction open

```sql
ROLLBACK;
SET LOCAL statement_timeout = '30s';
SELECT pg_backend_pid() AS pid_b, clock_timestamp() AS started_at;
UPDATE public.exercise_library
SET trainer_id = 'c1310000-0000-4000-8000-000000000099',
    is_custom = true
WHERE id = 'c1310000-c102-4000-8000-000000000002'
RETURNING id, trainer_id, is_custom;
SELECT pg_backend_pid() AS pid_b, txid_current_if_assigned() AS transaction_id,
       clock_timestamp() AS lock_held_at;
```

Require one row and stable PID B. **Do not commit.**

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
SET similar_exercise_id = 'c1310000-c102-4000-8000-000000000002'
WHERE id = 'c1310000-c102-4000-8000-000000000001'
RETURNING id, similar_exercise_id;
```

Require visible wait then SQLSTATE `55P03`. B may observe A's PID with
`01_observe_peer_wait.sql`. Immediate success is FAIL. Then in A:

```sql
ROLLBACK;
```

## B — commit reclassification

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
  target.trainer_id = 'c1310000-0000-4000-8000-000000000099'::uuid
    AND target.is_custom = true AS target_reclassified,
  (source.similar_exercise_id IS NULL
   AND target.trainer_id IS NOT NULL AND target.is_custom = true) AS passed
FROM public.exercise_library AS source
JOIN public.exercise_library AS target
  ON target.id = 'c1310000-c102-4000-8000-000000000002'
WHERE source.id = 'c1310000-c102-4000-8000-000000000001';
```

Require one row/all true, then `ROLLBACK;`.

## CLEANUP — B

```sql
DELETE FROM public.exercise_library
WHERE id IN (
  'c1310000-c102-4000-8000-000000000001'::uuid,
  'c1310000-c102-4000-8000-000000000002'::uuid
);
COMMIT;
SELECT count(*)::bigint AS c2_residue
FROM public.exercise_library
WHERE id::text LIKE 'c1310000-c102-%';
```

Require `c2_residue = 0`, then `ROLLBACK;`.

