WITH invalid_reference AS (
  SELECT source.id
  FROM public.exercise_library AS source
  LEFT JOIN public.exercise_library AS target
    ON target.id = source.similar_exercise_id
  WHERE source.similar_exercise_id IS NOT NULL
    AND NOT (
      source.trainer_id IS NOT NULL
      AND source.is_custom = true
      AND source.similar_exercise_id IS DISTINCT FROM source.id
      AND target.id IS NOT NULL
      AND target.trainer_id IS NULL
      AND target.is_custom = false
    )
)
SELECT
  (SELECT count(*)::bigint
   FROM public.exercise_library
   WHERE id::text LIKE 'c1310000-%') AS exercise_fixture_residue,
  (SELECT count(*)::bigint
   FROM auth.users
   WHERE id::text LIKE 'c1310000-%') AS auth_fixture_residue,
  (SELECT count(*)::bigint FROM invalid_reference) AS invalid_similarity_count,
  (SELECT count(*) FROM public.exercise_library
   WHERE id::text LIKE 'c1310000-%') = 0
    AND (SELECT count(*) FROM auth.users
         WHERE id::text LIKE 'c1310000-%') = 0
    AND NOT EXISTS (SELECT 1 FROM invalid_reference) AS passed;
