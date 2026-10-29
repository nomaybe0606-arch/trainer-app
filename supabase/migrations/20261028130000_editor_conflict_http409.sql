-- M41: deterministic editor conflicts must not request transaction retries.
-- Preserve runtime wrappers, signatures, metadata, ACL and RLS. PostgreSQL's
-- genuine serialization failures and their handlers are deliberately untouched.
DO $m41$
DECLARE
  f record;
  original_body text;
  updated_body text;
  definition text;
  before_metadata jsonb;
  after_metadata jsonb;
  match text[];
  message text;
  found_count integer;
  explicit_count integer;
  changed_functions integer := 0;
  changed_conflicts integer := 0;
  allowed_names constant text[] := ARRAY[
    'save_workout_plan_atomic','save_workout_plan_atomic_m32_base','save_workout_plan_atomic_m37_base',
    'reschedule_workout_atomic','reschedule_workout_atomic_m32_base','reschedule_workout_atomic_m37_base',
    'replace_remaining_workout_sets_atomic','replace_remaining_workout_sets_atomic_m32_base','replace_remaining_workout_sets_atomic_m37_base',
    'replace_workout_exercise_atomic'
  ];
  allowed_messages constant text[] := ARRAY[
    'Workout changed since it was loaded',
    'Workout exercise list changed since it was loaded',
    'Workout changed while rescheduling',
    'Workout exercise changed while replacing sets',
    'Workout exercise order changed since it was loaded',
    'Workout save target changed while moving exercise groups',
    'Workout merge target changed while moving exercise groups',
    'Workout sets changed while replacing exercise'
  ];
BEGIN
  IF to_regprocedure('public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])') IS NULL THEN
    RAISE EXCEPTION 'M41 requires M40; stop without replaying history';
  END IF;
  FOR f IN
    SELECT p.oid, p.proname, p.prosrc, pg_get_functiondef(p.oid) definition,
           to_jsonb(p)-'prosrc' metadata
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prokind='f' AND p.proname=ANY(allowed_names)
      AND p.prosrc ~* $code$ERRCODE\s*=\s*'40001'$code$
    ORDER BY p.proname, p.oid
  LOOP
    original_body := f.prosrc;
    updated_body := original_body;
    before_metadata := f.metadata;
    found_count := 0;
    SELECT count(*) INTO explicit_count FROM regexp_matches(original_body,
      $code$ERRCODE\s*=\s*'40001'$code$, 'gi');
    FOR match IN SELECT regexp_matches(original_body,
      $raise$(RAISE\s+EXCEPTION\s+(?:USING\s+ERRCODE\s*=\s*'40001'\s*,\s*MESSAGE\s*=\s*'([^']+)'|'([^']+)'\s+USING\s+ERRCODE\s*=\s*'40001'))$raise$, 'gi')
    LOOP
      message := coalesce(match[2],match[3]);
      IF NOT message=ANY(allowed_messages) THEN
        RAISE EXCEPTION 'Unreviewed conflict in %: %', f.proname, message;
      END IF;
      -- Replace only this exact reviewed RAISE, never an EXCEPTION handler,
      -- engine error, generic SQLSTATE or arbitrary literal elsewhere.
      updated_body := replace(updated_body,match[1],replace(match[1],'''40001''','''PT409'''));
      found_count := found_count+1;
    END LOOP;
    IF found_count<>explicit_count OR found_count=0 OR updated_body=original_body THEN
      RAISE EXCEPTION 'Unrecognised conflict syntax in %, refusing partial patch',f.proname;
    END IF;
    definition := replace(f.definition,original_body,updated_body);
    EXECUTE definition;
    SELECT to_jsonb(p)-'prosrc' INTO after_metadata FROM pg_proc p WHERE p.oid=f.oid;
    IF before_metadata IS DISTINCT FROM after_metadata THEN
      RAISE EXCEPTION 'Function metadata changed in %, aborting migration',f.proname;
    END IF;
    changed_functions := changed_functions+1;
    changed_conflicts := changed_conflicts+found_count;
  END LOOP;
  IF changed_functions<>6 OR changed_conflicts<>9 THEN
    RAISE EXCEPTION 'Unexpected editor conflict inventory: functions %, conflicts %; expected6/9',changed_functions,changed_conflicts;
  END IF;
END
$m41$;
