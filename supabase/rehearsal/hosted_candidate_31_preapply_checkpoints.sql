/*
  Read-only disposable prerequisite checks for migration 31.

  Save this result before apply. The data_fingerprint must equal checkpoint 04
  from the post-apply verifier. This file does not consult or mutate the ledger.
*/

WITH similarity_state AS (
  SELECT
    source.id,
    source.trainer_id,
    source.is_custom,
    source.is_archived,
    source.similar_exercise_id,
    target.trainer_id AS target_trainer_id,
    target.is_custom AS target_is_custom,
    target.is_archived AS target_is_archived,
    (
      source.similar_exercise_id IS NULL
      OR (
        source.trainer_id IS NOT NULL
        AND source.is_custom
        AND source.similar_exercise_id IS DISTINCT FROM source.id
        AND target.id IS NOT NULL
        AND target.trainer_id IS NULL
        AND NOT target.is_custom
      )
    ) IS TRUE AS valid
  FROM public.exercise_library AS source
  LEFT JOIN public.exercise_library AS target
    ON target.id = source.similar_exercise_id
), policy_state AS (
  SELECT
    count(*) FILTER (WHERE tablename = 'exercise_library')::bigint
      AS migration_29_exercise_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text), '' ORDER BY policyname, cmd
    ) FILTER (WHERE tablename = 'exercise_library'), ''))
      AS migration_29_exercise_fingerprint,
    count(*) FILTER (WHERE tablename IN (
      'workouts', 'workout_exercises', 'trainer_hidden_exercises'
    ))::bigint AS migration_30_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        tablename, policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text), '' ORDER BY tablename, policyname
    ) FILTER (WHERE tablename IN (
      'workouts', 'workout_exercises', 'trainer_hidden_exercises'
    )), '')) AS migration_30_fingerprint
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public'
), checkpoint AS (
  SELECT
    1 AS checkpoint_order,
    '01_candidate_objects_absent'::text AS checkpoint,
    (to_regprocedure('public.validate_exercise_similarity_target()') IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_trigger AS trigger_row
        WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
          AND trigger_row.tgname = 'validate_exercise_similarity_target'
          AND NOT trigger_row.tgisinternal
      )) AS passed,
    jsonb_build_object(
      'function_present', to_regprocedure(
        'public.validate_exercise_similarity_target()'
      ) IS NOT NULL,
      'trigger_present', EXISTS (
        SELECT 1 FROM pg_catalog.pg_trigger AS trigger_row
        WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
          AND trigger_row.tgname = 'validate_exercise_similarity_target'
          AND NOT trigger_row.tgisinternal
      )
    ) AS details

  UNION ALL

  SELECT
    2, '02_existing_similarity_data_valid',
    NOT EXISTS (SELECT 1 FROM similarity_state WHERE NOT valid),
    jsonb_build_object(
      'row_count', (SELECT count(*) FROM similarity_state),
      'non_null_count', (SELECT count(*) FROM similarity_state
        WHERE similar_exercise_id IS NOT NULL),
      'invalid_count', (SELECT count(*) FROM similarity_state WHERE NOT valid),
      'data_fingerprint', (SELECT pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(
          id, trainer_id, is_custom, is_archived, similar_exercise_id,
          target_trainer_id, target_is_custom, target_is_archived
        )::text), '' ORDER BY id
      ), '')) FROM similarity_state)
    )

  UNION ALL

  SELECT
    3, '03_migration_29_30_policy_prerequisites',
    migration_29_exercise_count = 4
      AND migration_29_exercise_fingerprint =
        'ba1c89f91824395a74e270bc98c324b5'
      AND migration_30_count = 12
      AND migration_30_fingerprint = 'ea0184ded73e8ffc416946ef82e27d28',
    to_jsonb(policy_state)
  FROM policy_state
)
SELECT
  checkpoint,
  passed,
  details,
  bool_and(passed) OVER () AS all_passed
FROM checkpoint
ORDER BY checkpoint_order;
