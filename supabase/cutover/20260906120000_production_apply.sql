-- AUTO-GENERATED FILE. DO NOT EDIT.
-- Source: supabase/migrations/20260906120000_transactional_workout_mutations.sql
-- Candidate SHA-256: 5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084
-- Production SQL Editor cutover bundle; no migration-ledger DML.
-- Production project: coachFlow (ref hcmkxgdavtxeeekvucis).

BEGIN;

/*
  # Transactional workout mutations

  Replaces three browser-orchestrated mutation graphs with one database
  transaction each: save/edit a workout aggregate, reschedule/merge a workout,
  and replace the remaining sets of one workout exercise.

  These RPCs are SECURITY DEFINER because each operation must mutate several
  RLS-protected tables atomically. Every function fixes search_path, derives the
  trainer from auth.uid(), performs its own ownership/reference checks, locks
  mutable rows in stable UUID order, and is executable only by authenticated.
*/

DO $migration_32_preflight$
DECLARE
  migration_owner_can_bypass_rls boolean;
BEGIN
  IF to_regclass('public.clients') IS NULL
     OR to_regclass('public.exercise_library') IS NULL
     OR to_regclass('public.workout_templates') IS NULL
     OR to_regclass('public.workouts') IS NULL
     OR to_regclass('public.workout_exercises') IS NULL
     OR to_regclass('public.workout_exercise_sets') IS NULL THEN
    RAISE EXCEPTION
      'Transactional workout mutations aborted: required relation is absent';
  END IF;

  SELECT role_row.rolsuper
      OR role_row.rolbypassrls
      OR bool_and(relation.relowner = role_row.oid)
  INTO migration_owner_can_bypass_rls
  FROM pg_catalog.pg_roles AS role_row
  CROSS JOIN pg_catalog.pg_class AS relation
  WHERE role_row.rolname = current_user
    AND relation.oid IN (
      'public.clients'::regclass,
      'public.exercise_library'::regclass,
      'public.workout_templates'::regclass,
      'public.workouts'::regclass,
      'public.workout_exercises'::regclass,
      'public.workout_exercise_sets'::regclass
    )
  GROUP BY role_row.rolsuper, role_row.rolbypassrls;

  IF migration_owner_can_bypass_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION
      'Transactional workout mutations aborted: function owner cannot safely access required relations';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid IN (
      'public.clients'::regclass,
      'public.exercise_library'::regclass,
      'public.workout_templates'::regclass,
      'public.workouts'::regclass,
      'public.workout_exercises'::regclass,
      'public.workout_exercise_sets'::regclass
    )
      AND NOT relation.relrowsecurity
  ) THEN
    RAISE EXCEPTION
      'Transactional workout mutations aborted: required RLS state drifted';
  END IF;

  IF to_regprocedure(
      'public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)'
    ) IS NOT NULL
     OR to_regprocedure(
      'public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)'
    ) IS NOT NULL
     OR to_regprocedure(
      'public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])'
    ) IS NOT NULL THEN
    RAISE EXCEPTION
      'Transactional workout mutations aborted: a migration-32 RPC already exists';
  END IF;
END
$migration_32_preflight$;

CREATE FUNCTION public.save_workout_plan_atomic(
  p_workout_id uuid,
  p_template_id uuid,
  p_client_id uuid,
  p_name text,
  p_scheduled_date date,
  p_scheduled_time time without time zone,
  p_entries jsonb,
  p_expected_updated_at timestamp with time zone DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $save_workout$
DECLARE
  v_trainer_id uuid := auth.uid();
  v_source public.workouts%ROWTYPE;
  v_target public.workouts%ROWTYPE;
  v_target_id uuid;
  v_entry record;
  v_workout_exercise_id uuid;
  v_previous_ids uuid[] := ARRAY[]::uuid[];
  v_kept_ids uuid[] := ARRAY[]::uuid[];
  v_entry_count integer;
  v_valid_count integer;
  v_existing_set_count integer;
BEGIN
  IF v_trainer_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'Authentication is required';
  END IF;

  IF p_client_id IS NULL OR p_entries IS NULL
     OR pg_catalog.jsonb_typeof(p_entries) <> 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout payload is invalid';
  END IF;

  SELECT count(*)::integer
  INTO v_entry_count
  FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
    workout_exercise_id uuid,
    exercise_id uuid,
    sets integer,
    reps integer,
    rpe numeric,
    rest_seconds integer,
    weight numeric
  );

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
    WHERE entry.exercise_id IS NULL
       OR entry.sets IS NULL OR entry.sets < 0
       OR entry.reps IS NULL OR entry.reps < 0
       OR entry.rest_seconds IS NULL OR entry.rest_seconds < 0
  ) OR EXISTS (
    SELECT entry.workout_exercise_id
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
    WHERE entry.workout_exercise_id IS NOT NULL
    GROUP BY entry.workout_exercise_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout entries are invalid';
  END IF;

  /* One advisory key serializes creation/merge decisions for a schedule slot. */
  IF p_scheduled_date IS NOT NULL AND p_scheduled_time IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      v_trainer_id::text || '|' || p_client_id::text || '|'
        || p_scheduled_date::text || '|' || p_scheduled_time::text,
      0
    ));
  END IF;

  /* Lock the source and every potential collision in stable UUID order. */
  PERFORM 1
  FROM public.workouts AS workout
  WHERE workout.id = p_workout_id
     OR (
       p_scheduled_date IS NOT NULL
       AND p_scheduled_time IS NOT NULL
       AND workout.trainer_id = v_trainer_id
       AND workout.client_id = p_client_id
       AND workout.scheduled_date = p_scheduled_date
       AND workout.scheduled_time = p_scheduled_time
       AND workout.status <> 'completed'
     )
  ORDER BY workout.id
  FOR UPDATE;

  IF p_workout_id IS NOT NULL THEN
    SELECT * INTO v_source
    FROM public.workouts AS workout
    WHERE workout.id = p_workout_id
      AND workout.trainer_id = v_trainer_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001',
        MESSAGE = 'Workout was not found or is unavailable';
    END IF;
    IF v_source.client_id IS DISTINCT FROM p_client_id THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = 'Workout client cannot be changed by save';
    END IF;
    IF p_expected_updated_at IS NOT NULL
       AND v_source.updated_at IS DISTINCT FROM p_expected_updated_at THEN
      RAISE EXCEPTION USING ERRCODE = '40001',
        MESSAGE = 'Workout changed since it was loaded';
    END IF;
  END IF;

  PERFORM 1
  FROM public.clients AS client
  WHERE client.id = p_client_id
    AND client.trainer_id = v_trainer_id
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Workout client is unavailable';
  END IF;

  IF p_template_id IS NOT NULL THEN
    PERFORM 1
    FROM public.workout_templates AS template
    WHERE template.id = p_template_id
      AND (
        (template.trainer_id = v_trainer_id
          AND template.is_global = false
          AND pg_catalog.lower(pg_catalog.btrim(template.category)) <> 'global')
        OR (template.trainer_id IS NULL AND template.is_global = true)
      )
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = 'Workout template is unavailable';
    END IF;
  END IF;

  v_target_id := p_workout_id;
  IF p_scheduled_date IS NOT NULL AND p_scheduled_time IS NOT NULL THEN
    SELECT candidate.* INTO v_target
    FROM public.workouts AS candidate
    WHERE candidate.trainer_id = v_trainer_id
      AND candidate.client_id = p_client_id
      AND candidate.scheduled_date = p_scheduled_date
      AND candidate.scheduled_time = p_scheduled_time
      AND candidate.status <> 'completed'
      AND candidate.id IS DISTINCT FROM p_workout_id
      AND (
        (p_workout_id IS NULL AND NOT EXISTS (
          SELECT 1 FROM public.workout_exercises AS target_exercise
          WHERE target_exercise.workout_id = candidate.id
        ))
        OR (p_workout_id IS NOT NULL AND (
          NOT EXISTS (
          SELECT 1 FROM public.workout_exercises AS source_exercise
          WHERE source_exercise.workout_id = p_workout_id
        )
          OR NOT EXISTS (
            SELECT 1 FROM public.workout_exercises AS target_exercise
            WHERE target_exercise.workout_id = candidate.id
          )
        ))
      )
    ORDER BY candidate.created_at, candidate.id
    LIMIT 1;

    IF FOUND THEN
      v_target_id := v_target.id;
    ELSIF EXISTS (
      SELECT 1 FROM public.workouts AS collision
      WHERE collision.trainer_id = v_trainer_id
        AND collision.client_id = p_client_id
        AND collision.scheduled_date = p_scheduled_date
        AND collision.scheduled_time = p_scheduled_time
        AND collision.status <> 'completed'
        AND collision.id IS DISTINCT FROM p_workout_id
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23505',
        MESSAGE = 'A populated workout already occupies this schedule slot';
    END IF;
  END IF;

  /* Lock aggregate children after parent locks, always in UUID order. */
  PERFORM 1
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.workout_id = ANY(
    pg_catalog.array_remove(ARRAY[p_workout_id, v_target_id]::uuid[], NULL)
  )
  ORDER BY workout_exercise.id
  FOR UPDATE;

  PERFORM 1
  FROM public.workout_exercise_sets AS workout_set
  JOIN public.workout_exercises AS workout_exercise
    ON workout_exercise.id = workout_set.workout_exercise_id
  WHERE workout_exercise.workout_id = ANY(
    pg_catalog.array_remove(ARRAY[p_workout_id, v_target_id]::uuid[], NULL)
  )
  ORDER BY workout_set.id
  FOR UPDATE OF workout_set;

  SELECT count(*)::integer INTO v_valid_count
  FROM (
    SELECT DISTINCT entry.exercise_id
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
  ) AS requested
  JOIN public.exercise_library AS exercise ON exercise.id = requested.exercise_id
  WHERE (exercise.trainer_id = v_trainer_id AND exercise.is_custom = true)
     OR (exercise.trainer_id IS NULL AND exercise.is_custom = false);

  IF v_valid_count <> (
    SELECT count(DISTINCT entry.exercise_id)::integer
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'A workout exercise is unavailable';
  END IF;

  PERFORM 1
  FROM public.exercise_library AS exercise
  JOIN (
    SELECT DISTINCT entry.exercise_id
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
  ) AS requested ON requested.exercise_id = exercise.id
  ORDER BY exercise.id
  FOR SHARE OF exercise;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
    WHERE entry.workout_exercise_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.workout_exercises AS existing
        WHERE existing.id = entry.workout_exercise_id
          AND existing.workout_id = ANY(
            pg_catalog.array_remove(ARRAY[p_workout_id, v_target_id]::uuid[], NULL)
          )
      )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout exercise list changed since it was loaded';
  END IF;

  IF v_target_id IS NULL THEN
    INSERT INTO public.workouts (
      client_id, trainer_id, template_id, name, scheduled_date,
      scheduled_time, status
    ) VALUES (
      p_client_id, v_trainer_id, p_template_id,
      coalesce(nullif(pg_catalog.btrim(p_name), ''), 'Workout'),
      p_scheduled_date, p_scheduled_time, 'scheduled'
    ) RETURNING id INTO v_target_id;
  ELSE
    IF p_workout_id IS NOT NULL AND v_target_id <> p_workout_id THEN
      /* A merge is permitted only when one side is empty; preserve source rows. */
      UPDATE public.workout_exercises
      SET workout_id = v_target_id
      WHERE workout_id = p_workout_id;
    END IF;

    UPDATE public.workouts
    SET name = coalesce(
          nullif(pg_catalog.btrim(p_name), ''), 'Workout'
        ),
        status = 'scheduled',
        template_id = p_template_id,
        scheduled_date = p_scheduled_date,
        scheduled_time = p_scheduled_time
    WHERE id = v_target_id;

    IF p_workout_id IS NOT NULL AND v_target_id <> p_workout_id THEN
      DELETE FROM public.workouts WHERE id = p_workout_id;
    END IF;
  END IF;

  SELECT coalesce(array_agg(workout_exercise.id), ARRAY[]::uuid[])
  INTO v_previous_ids
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.workout_id = v_target_id;

  /* Vacate the unique order namespace before rebuilding the requested order. */
  WITH ordered AS (
    SELECT workout_exercise.id,
      row_number() OVER (ORDER BY workout_exercise.id)::integer AS ordinal
    FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.workout_id = v_target_id
  )
  UPDATE public.workout_exercises AS workout_exercise
  SET order_index = -1000000 - ordered.ordinal
  FROM ordered
  WHERE workout_exercise.id = ordered.id;

  FOR v_entry IN
    SELECT
      nullif(item.value ->> 'workout_exercise_id', '')::uuid
        AS workout_exercise_id,
      (item.value ->> 'exercise_id')::uuid AS exercise_id,
      (item.value ->> 'sets')::integer AS sets,
      (item.value ->> 'reps')::integer AS reps,
      (item.value ->> 'rpe')::numeric AS rpe,
      (item.value ->> 'rest_seconds')::integer AS rest_seconds,
      (item.value ->> 'weight')::numeric AS weight,
      item.ordinal::integer - 1 AS order_index
    FROM pg_catalog.jsonb_array_elements(p_entries)
      WITH ORDINALITY AS item(value, ordinal)
    ORDER BY item.ordinal
  LOOP
    v_workout_exercise_id := v_entry.workout_exercise_id;

    IF v_workout_exercise_id IS NOT NULL
       AND v_workout_exercise_id = ANY(v_previous_ids) THEN
      UPDATE public.workout_exercises
      SET exercise_id = v_entry.exercise_id,
          order_index = v_entry.order_index,
          prescribed_sets = v_entry.sets,
          prescribed_reps = v_entry.reps,
          prescribed_rpe = v_entry.rpe,
          rest_seconds = v_entry.rest_seconds
      WHERE id = v_workout_exercise_id;
    ELSE
      INSERT INTO public.workout_exercises (
        workout_id, exercise_id, order_index, prescribed_sets,
        prescribed_reps, prescribed_rpe, rest_seconds
      ) VALUES (
        v_target_id, v_entry.exercise_id, v_entry.order_index, v_entry.sets,
        v_entry.reps, v_entry.rpe, v_entry.rest_seconds
      ) RETURNING id INTO v_workout_exercise_id;
    END IF;

    v_kept_ids := array_append(v_kept_ids, v_workout_exercise_id);

    SELECT count(*)::integer INTO v_existing_set_count
    FROM public.workout_exercise_sets AS workout_set
    WHERE workout_set.workout_exercise_id = v_workout_exercise_id;

    IF v_existing_set_count < v_entry.sets THEN
      INSERT INTO public.workout_exercise_sets (
        workout_exercise_id, set_number, weight, reps, rpe, completed
      )
      SELECT v_workout_exercise_id, generated.set_number,
        coalesce(v_entry.weight, 0), v_entry.reps, v_entry.rpe, false
      FROM pg_catalog.generate_series(
        v_existing_set_count + 1, v_entry.sets
      ) AS generated(set_number);
    ELSIF v_existing_set_count > v_entry.sets THEN
      DELETE FROM public.workout_exercise_sets AS workout_set
      WHERE workout_set.id IN (
        SELECT removable.id
        FROM public.workout_exercise_sets AS removable
        WHERE removable.workout_exercise_id = v_workout_exercise_id
        ORDER BY removable.set_number, removable.id
        OFFSET v_entry.sets
      );
    END IF;

    WITH numbered AS (
      SELECT workout_set.id,
        row_number() OVER (
          ORDER BY workout_set.set_number, workout_set.id
        )::integer AS set_number
      FROM public.workout_exercise_sets AS workout_set
      WHERE workout_set.workout_exercise_id = v_workout_exercise_id
    )
    UPDATE public.workout_exercise_sets AS workout_set
    SET set_number = numbered.set_number
    FROM numbered
    WHERE workout_set.id = numbered.id;
  END LOOP;

  DELETE FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.workout_id = v_target_id
    AND NOT (workout_exercise.id = ANY(v_kept_ids));

  IF pg_catalog.cardinality(v_kept_ids) <> v_entry_count THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'Workout was not saved with every requested exercise';
  END IF;

  RETURN v_target_id;
END
$save_workout$;

CREATE FUNCTION public.reschedule_workout_atomic(
  p_workout_id uuid,
  p_scheduled_date date,
  p_scheduled_time time without time zone,
  p_update_time boolean DEFAULT true,
  p_name text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $reschedule_workout$
DECLARE
  v_trainer_id uuid := auth.uid();
  v_source public.workouts%ROWTYPE;
  v_target public.workouts%ROWTYPE;
  v_effective_time time without time zone;
  v_source_has_exercises boolean;
  v_target_has_exercises boolean;
BEGIN
  IF v_trainer_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'Authentication is required';
  END IF;

  SELECT * INTO v_source
  FROM public.workouts AS workout
  WHERE workout.id = p_workout_id
    AND workout.trainer_id = v_trainer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'Workout was not found or is unavailable';
  END IF;

  v_effective_time := CASE
    WHEN p_update_time THEN p_scheduled_time
    ELSE v_source.scheduled_time
  END;

  IF p_scheduled_date IS NOT NULL AND v_effective_time IS NOT NULL
     AND v_source.status <> 'completed' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      v_trainer_id::text || '|' || v_source.client_id::text || '|'
        || p_scheduled_date::text || '|' || v_effective_time::text,
      0
    ));
  END IF;

  PERFORM 1
  FROM public.workouts AS workout
  WHERE workout.id = p_workout_id
     OR (
       p_scheduled_date IS NOT NULL
       AND v_effective_time IS NOT NULL
       AND v_source.status <> 'completed'
       AND workout.trainer_id = v_trainer_id
       AND workout.client_id = v_source.client_id
       AND workout.scheduled_date = p_scheduled_date
       AND workout.scheduled_time = v_effective_time
       AND workout.status <> 'completed'
     )
  ORDER BY workout.id
  FOR UPDATE;

  SELECT * INTO v_source
  FROM public.workouts AS workout
  WHERE workout.id = p_workout_id
    AND workout.trainer_id = v_trainer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout changed while rescheduling';
  END IF;

  v_effective_time := CASE
    WHEN p_update_time THEN p_scheduled_time
    ELSE v_source.scheduled_time
  END;

  IF p_scheduled_date IS NOT NULL AND v_effective_time IS NOT NULL
     AND v_source.status <> 'completed' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.workout_exercises AS source_exercise
      WHERE source_exercise.workout_id = p_workout_id
    ) INTO v_source_has_exercises;

    SELECT candidate.* INTO v_target
    FROM public.workouts AS candidate
    WHERE candidate.trainer_id = v_trainer_id
      AND candidate.client_id = v_source.client_id
      AND candidate.scheduled_date = p_scheduled_date
      AND candidate.scheduled_time = v_effective_time
      AND candidate.status <> 'completed'
      AND candidate.id <> p_workout_id
      AND (
        NOT v_source_has_exercises
        OR NOT EXISTS (
          SELECT 1 FROM public.workout_exercises AS target_exercise
          WHERE target_exercise.workout_id = candidate.id
        )
      )
    ORDER BY candidate.created_at, candidate.id
    LIMIT 1;

    IF FOUND THEN
      SELECT EXISTS (
        SELECT 1 FROM public.workout_exercises AS target_exercise
        WHERE target_exercise.workout_id = v_target.id
      ) INTO v_target_has_exercises;

      PERFORM 1
      FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.workout_id IN (p_workout_id, v_target.id)
      ORDER BY workout_exercise.id
      FOR UPDATE;

      IF NOT v_target_has_exercises THEN
        UPDATE public.workout_exercises
        SET workout_id = v_target.id
        WHERE workout_id = p_workout_id;

        UPDATE public.workouts
        SET name = coalesce(
              nullif(pg_catalog.btrim(p_name), ''), v_source.name
            ),
            status = v_source.status,
            template_id = v_source.template_id
        WHERE id = v_target.id;
      ELSIF p_name IS NOT NULL AND pg_catalog.btrim(p_name) <> '' THEN
        UPDATE public.workouts SET name = p_name WHERE id = v_target.id;
      END IF;

      DELETE FROM public.workouts WHERE id = p_workout_id;
      RETURN v_target.id;
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.workouts AS collision
      WHERE collision.trainer_id = v_trainer_id
        AND collision.client_id = v_source.client_id
        AND collision.scheduled_date = p_scheduled_date
        AND collision.scheduled_time = v_effective_time
        AND collision.status <> 'completed'
        AND collision.id <> p_workout_id
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23505',
        MESSAGE = 'A populated workout already occupies this schedule slot';
    END IF;
  END IF;

  UPDATE public.workouts
  SET scheduled_date = p_scheduled_date,
      scheduled_time = CASE
        WHEN p_update_time THEN p_scheduled_time
        ELSE scheduled_time
      END,
      name = CASE
        WHEN p_name IS NOT NULL AND pg_catalog.btrim(p_name) <> '' THEN p_name
        ELSE name
      END
  WHERE id = p_workout_id;

  RETURN p_workout_id;
END
$reschedule_workout$;

CREATE FUNCTION public.replace_remaining_workout_sets_atomic(
  p_workout_exercise_id uuid,
  p_replacement_exercise_id uuid,
  p_ordered_workout_exercise_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $replace_remaining_sets$
DECLARE
  v_trainer_id uuid := auth.uid();
  v_workout_id uuid;
  v_original public.workout_exercises%ROWTYPE;
  v_replacement_id uuid;
  v_remaining_ids uuid[];
  v_remaining_count integer;
  v_completed_count integer;
  v_source_index integer;
  v_next_order uuid[];
BEGIN
  IF v_trainer_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'Authentication is required';
  END IF;

  SELECT workout_exercise.workout_id INTO v_workout_id
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.id = p_workout_exercise_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'Workout exercise was not found or is unavailable';
  END IF;

  PERFORM 1
  FROM public.workouts AS workout
  WHERE workout.id = v_workout_id
    AND workout.trainer_id = v_trainer_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'Workout exercise was not found or is unavailable';
  END IF;

  PERFORM 1
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.workout_id = v_workout_id
  ORDER BY workout_exercise.id
  FOR UPDATE;

  SELECT * INTO v_original
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.id = p_workout_exercise_id
    AND workout_exercise.workout_id = v_workout_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout exercise changed while replacing sets';
  END IF;

  PERFORM 1
  FROM public.workout_exercise_sets AS workout_set
  JOIN public.workout_exercises AS workout_exercise
    ON workout_exercise.id = workout_set.workout_exercise_id
  WHERE workout_exercise.workout_id = v_workout_id
  ORDER BY workout_set.id
  FOR UPDATE OF workout_set;

  PERFORM 1
  FROM public.exercise_library AS exercise
  WHERE exercise.id = p_replacement_exercise_id
    AND (
      (exercise.trainer_id = v_trainer_id AND exercise.is_custom = true)
      OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
    )
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Replacement exercise is unavailable';
  END IF;

  IF p_ordered_workout_exercise_ids IS NULL
     OR pg_catalog.cardinality(p_ordered_workout_exercise_ids) <> (
       SELECT count(*) FROM public.workout_exercises AS workout_exercise
       WHERE workout_exercise.workout_id = v_workout_id
     )
     OR (
       SELECT count(DISTINCT ordered.id)
       FROM pg_catalog.unnest(p_ordered_workout_exercise_ids) AS ordered(id)
     ) <> pg_catalog.cardinality(p_ordered_workout_exercise_ids)
     OR EXISTS (
       (SELECT workout_exercise.id
        FROM public.workout_exercises AS workout_exercise
        WHERE workout_exercise.workout_id = v_workout_id
        EXCEPT
        SELECT ordered.id
        FROM pg_catalog.unnest(p_ordered_workout_exercise_ids) AS ordered(id))
       UNION ALL
       (SELECT ordered.id
        FROM pg_catalog.unnest(p_ordered_workout_exercise_ids) AS ordered(id)
        EXCEPT
        SELECT workout_exercise.id
        FROM public.workout_exercises AS workout_exercise
        WHERE workout_exercise.workout_id = v_workout_id)
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout exercise order changed since it was loaded';
  END IF;

  SELECT coalesce(array_agg(workout_set.id ORDER BY workout_set.set_number, workout_set.id), ARRAY[]::uuid[]),
    count(*)::integer
  INTO v_remaining_ids, v_remaining_count
  FROM public.workout_exercise_sets AS workout_set
  WHERE workout_set.workout_exercise_id = p_workout_exercise_id
    AND NOT workout_set.completed;

  IF v_remaining_count = 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'There are no remaining sets to replace';
  END IF;

  SELECT count(*)::integer INTO v_completed_count
  FROM public.workout_exercise_sets AS workout_set
  WHERE workout_set.workout_exercise_id = p_workout_exercise_id
    AND workout_set.completed;

  INSERT INTO public.workout_exercises (
    workout_id, exercise_id, order_index, prescribed_sets, prescribed_reps,
    prescribed_rpe, rest_seconds, notes, is_substitution,
    original_exercise_id
  ) VALUES (
    v_workout_id,
    p_replacement_exercise_id,
    -2000000,
    v_remaining_count,
    v_original.prescribed_reps,
    v_original.prescribed_rpe,
    v_original.rest_seconds,
    coalesce(v_original.notes, ''),
    true,
    v_original.exercise_id
  ) RETURNING id INTO v_replacement_id;

  UPDATE public.workout_exercise_sets
  SET workout_exercise_id = v_replacement_id
  WHERE id = ANY(v_remaining_ids);

  WITH completed AS (
    SELECT workout_set.id,
      row_number() OVER (
        ORDER BY workout_set.set_number, workout_set.id
      )::integer AS set_number
    FROM public.workout_exercise_sets AS workout_set
    WHERE workout_set.workout_exercise_id = p_workout_exercise_id
  )
  UPDATE public.workout_exercise_sets AS workout_set
  SET set_number = completed.set_number
  FROM completed
  WHERE workout_set.id = completed.id;

  WITH remaining AS (
    SELECT workout_set.id,
      row_number() OVER (
        ORDER BY workout_set.set_number, workout_set.id
      )::integer AS set_number
    FROM public.workout_exercise_sets AS workout_set
    WHERE workout_set.workout_exercise_id = v_replacement_id
  )
  UPDATE public.workout_exercise_sets AS workout_set
  SET set_number = remaining.set_number
  FROM remaining
  WHERE workout_set.id = remaining.id;

  UPDATE public.workout_exercises
  SET prescribed_sets = v_completed_count
  WHERE id = p_workout_exercise_id;

  v_source_index := pg_catalog.array_position(
    p_ordered_workout_exercise_ids, p_workout_exercise_id
  );
  v_next_order := p_ordered_workout_exercise_ids[1:v_source_index]
    || ARRAY[v_replacement_id]::uuid[]
    || p_ordered_workout_exercise_ids[v_source_index + 1:
      pg_catalog.cardinality(p_ordered_workout_exercise_ids)];

  WITH temporary AS (
    SELECT ordered.id, ordered.ordinality::integer AS ordinal
    FROM pg_catalog.unnest(v_next_order) WITH ORDINALITY AS ordered(id, ordinality)
  )
  UPDATE public.workout_exercises AS workout_exercise
  SET order_index = -1000000 - temporary.ordinal
  FROM temporary
  WHERE workout_exercise.id = temporary.id;

  WITH final_order AS (
    SELECT ordered.id, ordered.ordinality::integer - 1 AS order_index
    FROM pg_catalog.unnest(v_next_order) WITH ORDINALITY AS ordered(id, ordinality)
  )
  UPDATE public.workout_exercises AS workout_exercise
  SET order_index = final_order.order_index
  FROM final_order
  WHERE workout_exercise.id = final_order.id;

  /* Invalidate stale aggregate-save payloads after this child-graph mutation. */
  UPDATE public.workouts
  SET updated_at = pg_catalog.clock_timestamp()
  WHERE id = v_workout_id;

  RETURN v_replacement_id;
END
$replace_remaining_sets$;

REVOKE ALL ON FUNCTION public.save_workout_plan_atomic(
  uuid, uuid, uuid, text, date, time without time zone, jsonb,
  timestamp with time zone
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reschedule_workout_atomic(
  uuid, date, time without time zone, boolean, text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid, uuid, uuid[]
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_workout_plan_atomic(
  uuid, uuid, uuid, text, date, time without time zone, jsonb,
  timestamp with time zone
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reschedule_workout_atomic(
  uuid, date, time without time zone, boolean, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid, uuid, uuid[]
) TO authenticated;

COMMENT ON FUNCTION public.save_workout_plan_atomic(
  uuid, uuid, uuid, text, date, time without time zone, jsonb,
  timestamp with time zone
) IS 'Atomically creates or edits a trainer-owned workout aggregate.';
COMMENT ON FUNCTION public.reschedule_workout_atomic(
  uuid, date, time without time zone, boolean, text
) IS 'Atomically reschedules or merges a trainer-owned workout.';
COMMENT ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid, uuid, uuid[]
) IS 'Atomically moves incomplete sets into a replacement workout exercise.';

DO $migration_32_postcondition$
DECLARE
  function_oid oid;
  function_owner oid;
  function_signature text;
BEGIN
  FOREACH function_signature IN ARRAY ARRAY[
    'public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)',
    'public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)',
    'public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])'
  ]::text[]
  LOOP
    function_oid := to_regprocedure(function_signature);
    SELECT procedure_row.proowner INTO function_owner
    FROM pg_catalog.pg_proc AS procedure_row
    WHERE procedure_row.oid = function_oid;

    IF function_oid IS NULL OR NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_proc AS procedure_row
      WHERE procedure_row.oid = function_oid
        AND procedure_row.prosecdef
        AND procedure_row.proconfig = ARRAY['search_path=pg_catalog']::text[]
    ) THEN
      RAISE EXCEPTION
        'Transactional workout mutations aborted: unsafe function shape for %',
        function_signature;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM pg_catalog.aclexplode(coalesce(
        (SELECT procedure_row.proacl
         FROM pg_catalog.pg_proc AS procedure_row
         WHERE procedure_row.oid = function_oid),
        pg_catalog.acldefault('f', function_owner)
      )) AS privilege_row
      WHERE privilege_row.privilege_type = 'EXECUTE'
        AND privilege_row.grantee IN (
          0,
          coalesce((SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'anon'), 0)
        )
    ) OR NOT pg_catalog.has_function_privilege(
      'authenticated', function_oid, 'EXECUTE'
    ) THEN
      RAISE EXCEPTION
        'Transactional workout mutations aborted: unsafe function ACL for %',
        function_signature;
    END IF;
  END LOOP;
END
$migration_32_postcondition$;
COMMIT;

SELECT
  'migration_32_candidate_applied_factually'::text AS checkpoint,
  '5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084'::text
    AS candidate_sha256,
  (SELECT count(*) FROM pg_catalog.pg_proc AS procedure_row
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = procedure_row.pronamespace
    WHERE namespace.nspname = 'public'
      AND procedure_row.proname IN (
        'save_workout_plan_atomic',
        'reschedule_workout_atomic',
        'replace_remaining_workout_sets_atomic'
      ))::bigint AS migration_32_function_count,
  (SELECT count(*) FROM supabase_migrations.schema_migrations
    WHERE version::text = '20260906120000')::bigint
    AS migration_32_ledger_count,
  (
    to_regprocedure(
      'public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)'
    ) IS NOT NULL
    AND to_regprocedure(
      'public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)'
    ) IS NOT NULL
    AND to_regprocedure(
      'public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])'
    ) IS NOT NULL
    AND (SELECT count(*) FROM supabase_migrations.schema_migrations
      WHERE version::text = '20260906120000') = 0
  ) AS passed;