/*
  # Exercise group backend foundation

  Adds stable logical group slots without changing the frozen migration 32.
  A workout_exercise is a physical continuation segment; slot cardinality,
  rather than row cardinality, determines superset/triset/giant-set semantics.
*/

CREATE TABLE public.workout_exercise_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id uuid NOT NULL REFERENCES public.workouts(id) ON DELETE CASCADE,
  rest_between_exercises_seconds integer NOT NULL DEFAULT 0
    CHECK (rest_between_exercises_seconds BETWEEN 0 AND 3600),
  rest_between_rounds_seconds integer NOT NULL DEFAULT 90
    CHECK (rest_between_rounds_seconds BETWEEN 0 AND 3600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, workout_id)
);

CREATE TABLE public.workout_exercise_group_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id uuid NOT NULL REFERENCES public.workouts(id) ON DELETE CASCADE,
  group_id uuid,
  position integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT workout_group_slot_membership_shape CHECK (
    (group_id IS NULL AND position IS NULL)
    OR (group_id IS NOT NULL AND position IS NOT NULL AND position >= 0)
  ),
  CONSTRAINT workout_group_slot_group_fk
    FOREIGN KEY (group_id, workout_id)
    REFERENCES public.workout_exercise_groups(id, workout_id)
    ON DELETE CASCADE
    DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (id, workout_id)
);

ALTER TABLE public.workout_exercises
  ADD COLUMN group_slot_id uuid,
  ADD COLUMN continuation_index integer NOT NULL DEFAULT 0
    CHECK (continuation_index >= 0),
  ADD COLUMN round_offset integer NOT NULL DEFAULT 0
    CHECK (round_offset >= 0),
  ADD CONSTRAINT workout_exercises_group_slot_fk
    FOREIGN KEY (group_slot_id, workout_id)
    REFERENCES public.workout_exercise_group_slots(id, workout_id)
    ON DELETE NO ACTION
    DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT workout_exercises_continuation_shape CHECK (
    group_slot_id IS NOT NULL OR (continuation_index = 0 AND round_offset = 0)
  );

CREATE UNIQUE INDEX workout_group_slots_group_position_idx
  ON public.workout_exercise_group_slots(group_id, position)
  WHERE group_id IS NOT NULL;

CREATE UNIQUE INDEX workout_exercises_slot_continuation_idx
  ON public.workout_exercises(group_slot_id, continuation_index)
  WHERE group_slot_id IS NOT NULL;

CREATE INDEX workout_exercise_groups_workout_idx
  ON public.workout_exercise_groups(workout_id);
CREATE INDEX workout_group_slots_workout_idx
  ON public.workout_exercise_group_slots(workout_id);

CREATE TABLE public.workout_template_exercise_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL
    REFERENCES public.workout_templates(id) ON DELETE CASCADE,
  rest_between_exercises_seconds integer NOT NULL DEFAULT 0
    CHECK (rest_between_exercises_seconds BETWEEN 0 AND 3600),
  rest_between_rounds_seconds integer NOT NULL DEFAULT 90
    CHECK (rest_between_rounds_seconds BETWEEN 0 AND 3600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, template_id)
);

ALTER TABLE public.workout_template_exercises
  ADD COLUMN group_id uuid,
  ADD COLUMN group_order integer,
  ADD CONSTRAINT workout_template_exercise_group_shape CHECK (
    (group_id IS NULL AND group_order IS NULL)
    OR (group_id IS NOT NULL AND group_order IS NOT NULL AND group_order >= 0)
  ),
  ADD CONSTRAINT workout_template_exercise_group_fk
    FOREIGN KEY (group_id, template_id)
    REFERENCES public.workout_template_exercise_groups(id, template_id)
    ON DELETE NO ACTION
    DEFERRABLE INITIALLY DEFERRED;

CREATE UNIQUE INDEX workout_template_exercises_group_order_idx
  ON public.workout_template_exercises(group_id, group_order)
  WHERE group_id IS NOT NULL;
CREATE INDEX workout_template_exercise_groups_template_idx
  ON public.workout_template_exercise_groups(template_id);

CREATE TRIGGER set_workout_exercise_groups_updated_at
  BEFORE UPDATE ON public.workout_exercise_groups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER set_workout_exercise_group_slots_updated_at
  BEFORE UPDATE ON public.workout_exercise_group_slots
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER set_workout_template_exercise_groups_updated_at
  BEFORE UPDATE ON public.workout_template_exercise_groups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.workout_exercise_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_exercise_group_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_template_exercise_groups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Trainers read groups in own workouts"
  ON public.workout_exercise_groups FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workouts
    WHERE workouts.id = workout_exercise_groups.workout_id
      AND workouts.trainer_id = (SELECT auth.uid())
  ));

CREATE POLICY "Trainers read slots in own workouts"
  ON public.workout_exercise_group_slots FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workouts
    WHERE workouts.id = workout_exercise_group_slots.workout_id
      AND workouts.trainer_id = (SELECT auth.uid())
  ));

CREATE POLICY "Authenticated users read groups in visible templates"
  ON public.workout_template_exercise_groups FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workout_templates AS template
    WHERE template.id = workout_template_exercise_groups.template_id
      AND ((template.trainer_id = (SELECT auth.uid())
            AND NOT template.is_global
            AND lower(btrim(template.category)) <> 'global')
        OR (template.trainer_id IS NULL AND template.is_global))
  ));

CREATE POLICY "Trainers create groups in own private templates"
  ON public.workout_template_exercise_groups FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.workout_templates AS template
    WHERE template.id = workout_template_exercise_groups.template_id
      AND template.trainer_id = (SELECT auth.uid())
      AND NOT template.is_global
      AND lower(btrim(template.category)) <> 'global'
  ));

CREATE POLICY "Trainers update groups in own private templates"
  ON public.workout_template_exercise_groups FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workout_templates AS template
    WHERE template.id = workout_template_exercise_groups.template_id
      AND template.trainer_id = (SELECT auth.uid())
      AND NOT template.is_global
      AND lower(btrim(template.category)) <> 'global'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.workout_templates AS template
    WHERE template.id = workout_template_exercise_groups.template_id
      AND template.trainer_id = (SELECT auth.uid())
      AND NOT template.is_global
      AND lower(btrim(template.category)) <> 'global'
  ));

CREATE POLICY "Trainers delete groups from own private templates"
  ON public.workout_template_exercise_groups FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workout_templates AS template
    WHERE template.id = workout_template_exercise_groups.template_id
      AND template.trainer_id = (SELECT auth.uid())
      AND NOT template.is_global
      AND lower(btrim(template.category)) <> 'global'
  ));

REVOKE ALL ON public.workout_exercise_groups,
  public.workout_exercise_group_slots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.workout_exercise_groups,
  public.workout_exercise_group_slots TO authenticated;
REVOKE ALL ON public.workout_template_exercise_groups FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.workout_template_exercise_groups TO authenticated;

CREATE FUNCTION public.normalize_exercise_group_singletons()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $normalize_groups$
BEGIN
  DELETE FROM public.workout_exercise_group_slots AS slot
  WHERE NOT EXISTS (
    SELECT 1 FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.group_slot_id = slot.id
  );

  /* Keep a standalone slot when it owns continuation segments. */
  UPDATE public.workout_exercise_group_slots AS slot
  SET group_id = NULL, position = NULL
  WHERE slot.group_id IN (
    SELECT exercise_group.id
    FROM public.workout_exercise_groups AS exercise_group
    LEFT JOIN public.workout_exercise_group_slots AS member
      ON member.group_id = exercise_group.id
    GROUP BY exercise_group.id
    HAVING count(member.id) = 1
  );

  DELETE FROM public.workout_exercise_groups AS exercise_group
  WHERE NOT EXISTS (
    SELECT 1 FROM public.workout_exercise_group_slots AS slot
    WHERE slot.group_id = exercise_group.id
  );

  UPDATE public.workout_template_exercises AS template_exercise
  SET group_id = NULL, group_order = NULL
  WHERE template_exercise.group_id IN (
    SELECT template_group.id
    FROM public.workout_template_exercise_groups AS template_group
    LEFT JOIN public.workout_template_exercises AS member
      ON member.group_id = template_group.id
    GROUP BY template_group.id
    HAVING count(member.id) = 1
  );

  DELETE FROM public.workout_template_exercise_groups AS template_group
  WHERE NOT EXISTS (
    SELECT 1 FROM public.workout_template_exercises AS template_exercise
    WHERE template_exercise.group_id = template_group.id
  );
END
$normalize_groups$;

CREATE FUNCTION public.assert_exercise_group_integrity()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $assert_groups$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.workout_exercise_groups AS exercise_group
    LEFT JOIN public.workout_exercise_group_slots AS slot
      ON slot.group_id = exercise_group.id
    GROUP BY exercise_group.id
    HAVING count(slot.id) < 2
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise group must contain at least two logical slots';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT slot.group_id, count(*) AS slot_count,
        min(slot.position) AS minimum_position,
        max(slot.position) AS maximum_position
      FROM public.workout_exercise_group_slots AS slot
      WHERE slot.group_id IS NOT NULL
      GROUP BY slot.group_id
    ) AS grouped_slot
    WHERE grouped_slot.minimum_position <> 0
       OR grouped_slot.maximum_position <> grouped_slot.slot_count - 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise group slot positions must be contiguous from zero';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT workout_exercise.group_slot_id,
        count(*) AS segment_count,
        min(workout_exercise.continuation_index) AS minimum_index,
        max(workout_exercise.continuation_index) AS maximum_index
      FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.group_slot_id IS NOT NULL
      GROUP BY workout_exercise.group_slot_id
    ) AS continuation
    WHERE continuation.minimum_index <> 0
       OR continuation.maximum_index <> continuation.segment_count - 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise continuation indexes must be contiguous from zero';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT workout_exercise.id, workout_exercise.round_offset,
        coalesce(sum(workout_exercise.prescribed_sets) OVER (
          PARTITION BY workout_exercise.group_slot_id
          ORDER BY workout_exercise.continuation_index
          ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ), 0)::integer AS expected_offset
      FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.group_slot_id IS NOT NULL
    ) AS continuation
    WHERE continuation.round_offset <> continuation.expected_offset
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise continuation round offsets are invalid';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT workout_exercise.group_slot_id, count(*) AS segment_count,
        min(workout_exercise.order_index) AS minimum_order,
        max(workout_exercise.order_index) AS maximum_order
      FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.group_slot_id IS NOT NULL
      GROUP BY workout_exercise.group_slot_id
    ) AS slot_segment
    WHERE slot_segment.maximum_order - slot_segment.minimum_order + 1
      <> slot_segment.segment_count
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Continuation segments of a logical slot must remain contiguous';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT slot.group_id, count(workout_exercise.id) AS row_count,
        min(workout_exercise.order_index) AS minimum_order,
        max(workout_exercise.order_index) AS maximum_order
      FROM public.workout_exercise_group_slots AS slot
      JOIN public.workout_exercises AS workout_exercise
        ON workout_exercise.group_slot_id = slot.id
      WHERE slot.group_id IS NOT NULL
      GROUP BY slot.group_id
    ) AS group_row
    WHERE group_row.maximum_order - group_row.minimum_order + 1
      <> group_row.row_count
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Grouped logical slots must remain contiguous in workout order';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT slot.id, slot.position,
        row_number() OVER (
          PARTITION BY slot.group_id
          ORDER BY min(workout_exercise.order_index), slot.id
        )::integer - 1 AS expected_position
      FROM public.workout_exercise_group_slots AS slot
      JOIN public.workout_exercises AS workout_exercise
        ON workout_exercise.group_slot_id = slot.id
      WHERE slot.group_id IS NOT NULL
      GROUP BY slot.id, slot.group_id, slot.position
    ) AS ordered_slot
    WHERE ordered_slot.position <> ordered_slot.expected_position
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise group slot position disagrees with workout order';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.workout_exercise_group_slots AS slot
    JOIN public.workout_exercises AS workout_exercise
      ON workout_exercise.group_slot_id = slot.id
    WHERE slot.workout_id <> workout_exercise.workout_id
  ) OR EXISTS (
    SELECT 1
    FROM public.workout_exercise_groups AS exercise_group
    JOIN public.workout_exercise_group_slots AS slot
      ON slot.group_id = exercise_group.id
    WHERE slot.workout_id <> exercise_group.workout_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise group ownership graph is invalid';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.workout_template_exercise_groups AS template_group
    LEFT JOIN public.workout_template_exercises AS template_exercise
      ON template_exercise.group_id = template_group.id
    GROUP BY template_group.id
    HAVING count(template_exercise.id) < 2
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Template exercise group must contain at least two exercises';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT template_exercise.group_id, count(*) AS member_count,
        min(template_exercise.group_order) AS minimum_order,
        max(template_exercise.group_order) AS maximum_order,
        min(template_exercise.order_index) AS minimum_global_order,
        max(template_exercise.order_index) AS maximum_global_order
      FROM public.workout_template_exercises AS template_exercise
      WHERE template_exercise.group_id IS NOT NULL
      GROUP BY template_exercise.group_id
    ) AS template_group
    WHERE template_group.minimum_order <> 0
       OR template_group.maximum_order <> template_group.member_count - 1
       OR template_group.maximum_global_order
          - template_group.minimum_global_order + 1 <> template_group.member_count
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Template exercise group order must be contiguous';
  END IF;


  IF EXISTS (
    SELECT 1
    FROM (
      SELECT template_exercise.id, template_exercise.group_order,
        row_number() OVER (
          PARTITION BY template_exercise.group_id
          ORDER BY template_exercise.order_index, template_exercise.id
        )::integer - 1 AS expected_group_order
      FROM public.workout_template_exercises AS template_exercise
      WHERE template_exercise.group_id IS NOT NULL
    ) AS ordered_template_exercise
    WHERE ordered_template_exercise.group_order
      <> ordered_template_exercise.expected_group_order
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Template group order disagrees with template exercise order';
  END IF;
END
$assert_groups$;

CREATE FUNCTION public.enforce_exercise_group_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $enforce_groups$
BEGIN
  PERFORM public.normalize_exercise_group_singletons();
  PERFORM public.assert_exercise_group_integrity();
  RETURN NULL;
END
$enforce_groups$;

CREATE CONSTRAINT TRIGGER enforce_workout_exercise_group_integrity
  AFTER INSERT OR UPDATE OR DELETE ON public.workout_exercise_groups
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.enforce_exercise_group_integrity();
CREATE CONSTRAINT TRIGGER enforce_workout_group_slot_integrity
  AFTER INSERT OR UPDATE OR DELETE ON public.workout_exercise_group_slots
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.enforce_exercise_group_integrity();
CREATE CONSTRAINT TRIGGER enforce_workout_exercise_membership_integrity
  AFTER INSERT OR UPDATE OR DELETE ON public.workout_exercises
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.enforce_exercise_group_integrity();
CREATE CONSTRAINT TRIGGER enforce_template_exercise_group_integrity
  AFTER INSERT OR UPDATE OR DELETE ON public.workout_template_exercise_groups
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.enforce_exercise_group_integrity();
CREATE CONSTRAINT TRIGGER enforce_template_exercise_membership_integrity
  AFTER INSERT OR UPDATE OR DELETE ON public.workout_template_exercises
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.enforce_exercise_group_integrity();

REVOKE ALL ON FUNCTION public.normalize_exercise_group_singletons() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assert_exercise_group_integrity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_exercise_group_integrity() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.apply_workout_exercise_group_payload(
  p_workout_id uuid,
  p_template_id uuid,
  p_entries jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $apply_group_payload$
DECLARE
  has_explicit_group_payload boolean;
  group_row record;
  slot_row record;
  entry_row record;
  generated_group_id uuid;
  generated_slot_id uuid;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_entries) AS item(value)
    WHERE item.value ?| ARRAY[
      'group_id', 'group_slot_id', 'group_order', 'continuation_index',
      'round_offset', 'group_rest_between_exercises_seconds',
      'group_rest_between_rounds_seconds'
    ]
  ) INTO has_explicit_group_payload;

  IF NOT has_explicit_group_payload THEN
    /* Old callers preserve an already-grouped aggregate exactly as it is. */
    IF EXISTS (
      SELECT 1 FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.workout_id = p_workout_id
        AND workout_exercise.group_slot_id IS NOT NULL
    ) OR p_template_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.workout_template_exercises AS template_exercise
      WHERE template_exercise.template_id = p_template_id
        AND template_exercise.group_id IS NOT NULL
    ) THEN
      PERFORM public.normalize_exercise_group_singletons();
      PERFORM public.assert_exercise_group_integrity();
      RETURN;
    END IF;

    /* Auto-materialize template groups only for an exact ordered template copy. */
    IF (SELECT count(*) FROM public.workout_template_exercises
        WHERE template_id = p_template_id) <> pg_catalog.jsonb_array_length(p_entries)
       OR EXISTS (
         SELECT 1
         FROM pg_catalog.jsonb_array_elements(p_entries)
           WITH ORDINALITY AS item(value, ordinal)
         LEFT JOIN public.workout_template_exercises AS template_exercise
           ON template_exercise.template_id = p_template_id
          AND template_exercise.order_index = item.ordinal::integer - 1
         WHERE template_exercise.id IS NULL
            OR template_exercise.exercise_id IS DISTINCT FROM
              (item.value ->> 'exercise_id')::uuid
       ) THEN
      RETURN;
    END IF;

    FOR group_row IN
      SELECT template_group.*
      FROM public.workout_template_exercise_groups AS template_group
      WHERE template_group.template_id = p_template_id
      ORDER BY template_group.id
    LOOP
      generated_group_id := pg_catalog.gen_random_uuid();
      INSERT INTO public.workout_exercise_groups(
        id, workout_id, rest_between_exercises_seconds,
        rest_between_rounds_seconds
      ) VALUES (
        generated_group_id, p_workout_id,
        group_row.rest_between_exercises_seconds,
        group_row.rest_between_rounds_seconds
      );

      FOR slot_row IN
        SELECT template_exercise.order_index, template_exercise.group_order
        FROM public.workout_template_exercises AS template_exercise
        WHERE template_exercise.template_id = p_template_id
          AND template_exercise.group_id = group_row.id
        ORDER BY template_exercise.group_order
      LOOP
        generated_slot_id := pg_catalog.gen_random_uuid();
        INSERT INTO public.workout_exercise_group_slots(
          id, workout_id, group_id, position
        ) VALUES (
          generated_slot_id, p_workout_id, generated_group_id,
          slot_row.group_order
        );

        UPDATE public.workout_exercises AS workout_exercise
        SET group_slot_id = generated_slot_id,
            continuation_index = 0,
            round_offset = 0
        WHERE workout_exercise.workout_id = p_workout_id
          AND workout_exercise.order_index = slot_row.order_index;
      END LOOP;
    END LOOP;

    PERFORM public.normalize_exercise_group_singletons();
    PERFORM public.assert_exercise_group_integrity();
    RETURN;
  END IF;

  IF pg_catalog.jsonb_array_length(p_entries) <> (
    SELECT count(*) FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.workout_id = p_workout_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout group payload does not match the saved exercise list';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      group_id uuid, group_slot_id uuid, group_order integer,
      continuation_index integer, round_offset integer,
      group_rest_between_exercises_seconds integer,
      group_rest_between_rounds_seconds integer
    )
    WHERE (entry.group_id IS NOT NULL AND
          (entry.group_slot_id IS NULL OR entry.group_order IS NULL
           OR entry.group_rest_between_exercises_seconds IS NULL
           OR entry.group_rest_between_rounds_seconds IS NULL))
       OR (entry.group_id IS NULL AND entry.group_order IS NOT NULL)
       OR coalesce(entry.group_order, 0) < 0
       OR coalesce(entry.continuation_index, 0) < 0
       OR coalesce(entry.round_offset, 0) < 0
       OR coalesce(entry.group_rest_between_exercises_seconds, 0)
          NOT BETWEEN 0 AND 3600
       OR coalesce(entry.group_rest_between_rounds_seconds, 0)
          NOT BETWEEN 0 AND 3600
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout group payload is invalid';
  END IF;

  IF EXISTS (
    SELECT entry.group_id
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      group_id uuid, group_slot_id uuid, group_order integer,
      group_rest_between_exercises_seconds integer,
      group_rest_between_rounds_seconds integer
    )
    WHERE entry.group_id IS NOT NULL
    GROUP BY entry.group_id
    HAVING count(DISTINCT entry.group_rest_between_exercises_seconds) <> 1
       OR count(DISTINCT entry.group_rest_between_rounds_seconds) <> 1
  ) OR EXISTS (
    SELECT entry.group_slot_id
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      group_id uuid, group_slot_id uuid, group_order integer
    )
    WHERE entry.group_slot_id IS NOT NULL
    GROUP BY entry.group_slot_id
    HAVING count(DISTINCT entry.group_id) > 1
       OR count(*) FILTER (WHERE entry.group_id IS NULL) NOT IN (0, count(*))
       OR count(DISTINCT entry.group_order) > 1
       OR count(*) FILTER (WHERE entry.group_order IS NULL) NOT IN (0, count(*))
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout group identity is inconsistent';
  END IF;

  IF EXISTS (
    WITH parsed AS (
      SELECT entry.*, item.ordinal::integer - 1 AS ordinal
      FROM pg_catalog.jsonb_array_elements(p_entries)
        WITH ORDINALITY AS item(value, ordinal)
      CROSS JOIN LATERAL pg_catalog.jsonb_to_record(item.value) AS entry(
        group_id uuid, group_slot_id uuid, group_order integer,
        continuation_index integer, round_offset integer, sets integer
      )
    ), continued AS (
      SELECT parsed.*,
        coalesce(sum(parsed.sets) OVER (
          PARTITION BY parsed.group_slot_id
          ORDER BY coalesce(parsed.continuation_index, 0)
          ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ), 0)::integer AS expected_offset,
        count(*) OVER (PARTITION BY parsed.group_slot_id) AS segment_count,
        min(parsed.ordinal) OVER (PARTITION BY parsed.group_slot_id) AS first_order,
        max(parsed.ordinal) OVER (PARTITION BY parsed.group_slot_id) AS last_order
      FROM parsed
      WHERE parsed.group_slot_id IS NOT NULL
    )
    SELECT 1 FROM continued
    WHERE coalesce(continued.round_offset, 0) <> continued.expected_offset
       OR continued.last_order - continued.first_order + 1
          <> continued.segment_count
  ) OR EXISTS (
    WITH parsed AS (
      SELECT entry.*, item.ordinal::integer - 1 AS ordinal
      FROM pg_catalog.jsonb_array_elements(p_entries)
        WITH ORDINALITY AS item(value, ordinal)
      CROSS JOIN LATERAL pg_catalog.jsonb_to_record(item.value) AS entry(
        group_id uuid, group_slot_id uuid, group_order integer
      )
    ), logical_slots AS (
      SELECT group_id, group_slot_id, group_order,
        min(ordinal) AS first_order, max(ordinal) AS last_order
      FROM parsed WHERE group_id IS NOT NULL
      GROUP BY group_id, group_slot_id, group_order
    ), grouped AS (
      SELECT group_id, count(*) AS slot_count,
        min(group_order) AS first_position,
        max(group_order) AS last_position,
        min(first_order) AS first_order,
        max(last_order) AS last_order,
        sum(last_order - first_order + 1) AS physical_count
      FROM logical_slots GROUP BY group_id
    )
    SELECT 1 FROM grouped
    WHERE first_position <> 0 OR last_position <> slot_count - 1
       OR last_order - first_order + 1 <> physical_count
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout group ordering or continuation chain is invalid';
  END IF;

  /* Rebuild only grouping metadata; M32 has already preserved rows and sets. */
  UPDATE public.workout_exercises AS workout_exercise
  SET group_slot_id = NULL, continuation_index = 0, round_offset = 0
  WHERE workout_exercise.workout_id = p_workout_id;
  DELETE FROM public.workout_exercise_group_slots AS slot
  WHERE slot.workout_id = p_workout_id;
  DELETE FROM public.workout_exercise_groups AS exercise_group
  WHERE exercise_group.workout_id = p_workout_id;

  FOR group_row IN
    SELECT entry.group_id,
      min(entry.group_rest_between_exercises_seconds) AS between_exercises,
      min(entry.group_rest_between_rounds_seconds) AS between_rounds
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      group_id uuid, group_slot_id uuid,
      group_rest_between_exercises_seconds integer,
      group_rest_between_rounds_seconds integer
    )
    WHERE entry.group_id IS NOT NULL
    GROUP BY entry.group_id
    HAVING count(DISTINCT entry.group_slot_id) >= 2
    ORDER BY entry.group_id
  LOOP
    INSERT INTO public.workout_exercise_groups(
      id, workout_id, rest_between_exercises_seconds,
      rest_between_rounds_seconds
    ) VALUES (
      group_row.group_id, p_workout_id, group_row.between_exercises,
      group_row.between_rounds
    );
  END LOOP;

  FOR slot_row IN
    WITH parsed AS (
      SELECT entry.*
      FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
        group_id uuid, group_slot_id uuid, group_order integer,
        continuation_index integer
      )
    ), slot_summary AS (
      SELECT group_id, group_slot_id, min(group_order) AS group_order,
        count(*) AS segment_count
      FROM parsed
      WHERE group_slot_id IS NOT NULL
      GROUP BY group_id, group_slot_id
    )
    SELECT summary.group_slot_id,
      CASE WHEN exercise_group.id IS NULL THEN NULL ELSE summary.group_id END AS group_id,
      CASE WHEN exercise_group.id IS NULL THEN NULL ELSE summary.group_order END AS group_order
    FROM slot_summary AS summary
    LEFT JOIN public.workout_exercise_groups AS exercise_group
      ON exercise_group.id = summary.group_id
     AND exercise_group.workout_id = p_workout_id
    WHERE exercise_group.id IS NOT NULL OR summary.segment_count > 1
    ORDER BY summary.group_slot_id
  LOOP
    INSERT INTO public.workout_exercise_group_slots(
      id, workout_id, group_id, position
    ) VALUES (
      slot_row.group_slot_id, p_workout_id, slot_row.group_id,
      slot_row.group_order
    );
  END LOOP;

  FOR entry_row IN
    SELECT item.ordinal::integer - 1 AS order_index,
      entry.group_slot_id, coalesce(entry.continuation_index, 0) AS continuation_index,
      coalesce(entry.round_offset, 0) AS round_offset
    FROM pg_catalog.jsonb_array_elements(p_entries)
      WITH ORDINALITY AS item(value, ordinal)
    CROSS JOIN LATERAL pg_catalog.jsonb_to_record(item.value) AS entry(
      group_slot_id uuid, continuation_index integer, round_offset integer
    )
    ORDER BY item.ordinal
  LOOP
    UPDATE public.workout_exercises AS workout_exercise
    SET group_slot_id = slot.id,
        continuation_index = CASE WHEN slot.id IS NULL THEN 0
          ELSE entry_row.continuation_index END,
        round_offset = CASE WHEN slot.id IS NULL THEN 0
          ELSE entry_row.round_offset END
    FROM (SELECT entry_row.group_slot_id AS id) AS requested
    LEFT JOIN public.workout_exercise_group_slots AS slot
      ON slot.id = requested.id AND slot.workout_id = p_workout_id
    WHERE workout_exercise.workout_id = p_workout_id
      AND workout_exercise.order_index = entry_row.order_index;
  END LOOP;

  PERFORM public.normalize_exercise_group_singletons();
  PERFORM public.assert_exercise_group_integrity();
END
$apply_group_payload$;

REVOKE ALL ON FUNCTION public.apply_workout_exercise_group_payload(uuid,uuid,jsonb)
  FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.save_workout_plan_atomic(
  uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone
) RENAME TO save_workout_plan_atomic_m32_base;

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
AS $save_grouped_workout$
DECLARE
  v_trainer_id uuid := auth.uid();
  result_workout_id uuid;
  merge_target_id uuid;
BEGIN
  IF p_workout_id IS NOT NULL
     AND p_scheduled_date IS NOT NULL AND p_scheduled_time IS NOT NULL
     AND v_trainer_id IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      v_trainer_id::text || '|' || p_client_id::text || '|'
        || p_scheduled_date::text || '|' || p_scheduled_time::text,
      0
    ));

    SELECT candidate.id INTO merge_target_id
    FROM public.workouts AS candidate
    WHERE candidate.trainer_id = v_trainer_id
      AND candidate.client_id = p_client_id
      AND candidate.scheduled_date = p_scheduled_date
      AND candidate.scheduled_time = p_scheduled_time
      AND candidate.status <> 'completed'
      AND candidate.id <> p_workout_id
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.workout_exercises AS source_exercise
          WHERE source_exercise.workout_id = p_workout_id
        )
        OR NOT EXISTS (
          SELECT 1 FROM public.workout_exercises AS target_exercise
          WHERE target_exercise.workout_id = candidate.id
        )
      )
    ORDER BY candidate.created_at, candidate.id
    LIMIT 1
    FOR UPDATE;

    IF merge_target_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.workout_exercise_group_slots AS slot
      WHERE slot.workout_id = p_workout_id
    ) THEN
      UPDATE public.workout_exercise_groups
      SET workout_id = merge_target_id
      WHERE workout_id = p_workout_id;
      UPDATE public.workout_exercise_group_slots
      SET workout_id = merge_target_id
      WHERE workout_id = p_workout_id;
    END IF;
  END IF;

  result_workout_id := public.save_workout_plan_atomic_m32_base(
    p_workout_id, p_template_id, p_client_id, p_name, p_scheduled_date,
    p_scheduled_time, p_entries, p_expected_updated_at
  );
  IF merge_target_id IS NOT NULL
     AND result_workout_id IS DISTINCT FROM merge_target_id THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout save target changed while moving exercise groups';
  END IF;
  PERFORM public.apply_workout_exercise_group_payload(
    result_workout_id, p_template_id, p_entries
  );
  RETURN result_workout_id;
END
$save_grouped_workout$;

ALTER FUNCTION public.reschedule_workout_atomic(
  uuid,date,time without time zone,boolean,text
) RENAME TO reschedule_workout_atomic_m32_base;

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
AS $reschedule_grouped_workout$
DECLARE
  v_trainer_id uuid := auth.uid();
  source_workout public.workouts%ROWTYPE;
  target_workout public.workouts%ROWTYPE;
  effective_time time without time zone;
  source_has_exercises boolean;
  result_workout_id uuid;
BEGIN
  SELECT * INTO source_workout
  FROM public.workouts AS workout
  WHERE workout.id = p_workout_id
    AND workout.trainer_id = v_trainer_id;

  IF FOUND THEN
    effective_time := CASE WHEN p_update_time THEN p_scheduled_time
      ELSE source_workout.scheduled_time END;

    IF p_scheduled_date IS NOT NULL AND effective_time IS NOT NULL
       AND source_workout.status <> 'completed' THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
        v_trainer_id::text || '|' || source_workout.client_id::text || '|'
          || p_scheduled_date::text || '|' || effective_time::text,
        0
      ));

      SELECT EXISTS (
        SELECT 1 FROM public.workout_exercises AS source_exercise
        WHERE source_exercise.workout_id = p_workout_id
      ) INTO source_has_exercises;

      SELECT candidate.* INTO target_workout
      FROM public.workouts AS candidate
      WHERE candidate.trainer_id = v_trainer_id
        AND candidate.client_id = source_workout.client_id
        AND candidate.scheduled_date = p_scheduled_date
        AND candidate.scheduled_time = effective_time
        AND candidate.status <> 'completed'
        AND candidate.id <> p_workout_id
        AND (
          NOT source_has_exercises
          OR NOT EXISTS (
            SELECT 1 FROM public.workout_exercises AS target_exercise
            WHERE target_exercise.workout_id = candidate.id
          )
        )
      ORDER BY candidate.created_at, candidate.id
      LIMIT 1
      FOR UPDATE;

      IF FOUND AND EXISTS (
        SELECT 1 FROM public.workout_exercise_group_slots AS slot
        WHERE slot.workout_id = p_workout_id
      ) THEN
        /* Deferred composite FKs allow the complete graph to move atomically. */
        UPDATE public.workout_exercise_groups
        SET workout_id = target_workout.id
        WHERE workout_id = p_workout_id;
        UPDATE public.workout_exercise_group_slots
        SET workout_id = target_workout.id
        WHERE workout_id = p_workout_id;
      END IF;
    END IF;
  END IF;

  result_workout_id := public.reschedule_workout_atomic_m32_base(
    p_workout_id, p_scheduled_date, p_scheduled_time, p_update_time, p_name
  );

  IF target_workout.id IS NOT NULL
     AND result_workout_id IS DISTINCT FROM target_workout.id THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout merge target changed while moving exercise groups';
  END IF;

  PERFORM public.normalize_exercise_group_singletons();
  PERFORM public.assert_exercise_group_integrity();
  RETURN result_workout_id;
END
$reschedule_grouped_workout$;

ALTER FUNCTION public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])
  RENAME TO replace_remaining_workout_sets_atomic_m32_base;

CREATE FUNCTION public.replace_remaining_workout_sets_atomic(
  p_workout_exercise_id uuid,
  p_replacement_exercise_id uuid,
  p_ordered_workout_exercise_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $replace_grouped_remaining_sets$
DECLARE
  v_trainer_id uuid := auth.uid();
  source_slot_id uuid;
  source_continuation_index integer;
  source_round_offset integer;
  completed_source_count integer;
  next_continuation_index integer;
  replacement_id uuid;
BEGIN
  SELECT workout_exercise.group_slot_id,
    workout_exercise.continuation_index,
    workout_exercise.round_offset,
    count(workout_set.id) FILTER (WHERE workout_set.completed)::integer
  INTO source_slot_id, source_continuation_index, source_round_offset,
    completed_source_count
  FROM public.workout_exercises AS workout_exercise
  JOIN public.workouts AS workout ON workout.id = workout_exercise.workout_id
  LEFT JOIN public.workout_exercise_sets AS workout_set
    ON workout_set.workout_exercise_id = workout_exercise.id
  WHERE workout_exercise.id = p_workout_exercise_id
    AND workout.trainer_id = v_trainer_id
  GROUP BY workout_exercise.group_slot_id,
    workout_exercise.continuation_index, workout_exercise.round_offset;

  replacement_id := public.replace_remaining_workout_sets_atomic_m32_base(
    p_workout_exercise_id, p_replacement_exercise_id,
    p_ordered_workout_exercise_ids
  );

  IF source_slot_id IS NOT NULL THEN
    SELECT coalesce(max(workout_exercise.continuation_index), -1) + 1
    INTO next_continuation_index
    FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.group_slot_id = source_slot_id;

    UPDATE public.workout_exercises
    SET group_slot_id = source_slot_id,
        continuation_index = next_continuation_index,
        round_offset = source_round_offset + completed_source_count
    WHERE id = replacement_id;
  END IF;

  PERFORM public.assert_exercise_group_integrity();
  RETURN replacement_id;
END
$replace_grouped_remaining_sets$;

REVOKE ALL ON FUNCTION public.save_workout_plan_atomic_m32_base(
  uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reschedule_workout_atomic_m32_base(
  uuid,date,time without time zone,boolean,text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.replace_remaining_workout_sets_atomic_m32_base(
  uuid,uuid,uuid[]
) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.save_workout_plan_atomic(
  uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reschedule_workout_atomic(
  uuid,date,time without time zone,boolean,text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid,uuid,uuid[]
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_workout_plan_atomic(
  uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reschedule_workout_atomic(
  uuid,date,time without time zone,boolean,text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid,uuid,uuid[]
) TO authenticated;

COMMENT ON FUNCTION public.save_workout_plan_atomic(
  uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone
) IS 'Atomically creates or edits a trainer-owned workout aggregate, including stable logical exercise group slots.';
COMMENT ON FUNCTION public.reschedule_workout_atomic(
  uuid,date,time without time zone,boolean,text
) IS 'Atomically reschedules or merges a trainer-owned workout and its exercise groups.';
COMMENT ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid,uuid,uuid[]
) IS 'Atomically moves incomplete sets into the next continuation segment of the same logical group slot.';

DO $exercise_group_postcondition$
DECLARE
  signature text;
  function_oid oid;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)',
    'public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)',
    'public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])'
  ]::text[] LOOP
    function_oid := to_regprocedure(signature);
    IF function_oid IS NULL OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_proc AS procedure_row
      WHERE procedure_row.oid = function_oid
        AND procedure_row.prosecdef
        AND procedure_row.proconfig = ARRAY['search_path=pg_catalog']::text[]
    ) OR NOT pg_catalog.has_function_privilege(
      'authenticated', function_oid, 'EXECUTE'
    ) OR pg_catalog.has_function_privilege('anon', function_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Exercise group foundation has an unsafe RPC: %', signature;
    END IF;
  END LOOP;

  PERFORM public.normalize_exercise_group_singletons();
  PERFORM public.assert_exercise_group_integrity();
END
$exercise_group_postcondition$;
