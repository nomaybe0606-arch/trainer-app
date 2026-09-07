/* Creates disposable-only fixtures and generic C1-C4 worker harness. */
BEGIN;

DO $gate$
BEGIN
  IF current_database()<>'postgres' OR current_user<>'postgres'
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname='pg_cron')
     OR to_regnamespace('phase1c_m31_concurrency') IS NULL
     OR EXISTS (SELECT 1 FROM public.exercise_library WHERE id::text LIKE 'c1310000-%')
     OR EXISTS (SELECT 1 FROM auth.users WHERE id::text LIKE 'c1310000-%')
     OR EXISTS (SELECT 1 FROM public.trainer_profiles WHERE id::text LIKE 'c1310000-%')
     OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id::text LIKE 'c1310000-%') THEN
    RAISE EXCEPTION 'STOP: setup preconditions failed';
  END IF;
  IF (SELECT value FROM phase1c_m31_concurrency.baseline
      WHERE key='transaction_probe_pass') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'STOP: transaction-control worker probe did not PASS';
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job) THEN
    RAISE EXCEPTION 'STOP: unexpected pre-existing cron jobs';
  END IF;
END $gate$;

CREATE TABLE phase1c_m31_concurrency.evidence (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scenario text NOT NULL,
  worker text NOT NULL,
  step text NOT NULL,
  backend_pid integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sqlstate text,
  error_message text,
  expected_result text NOT NULL,
  actual_result text NOT NULL,
  passed boolean NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE phase1c_m31_concurrency.claims (
  scenario text NOT NULL,
  worker text NOT NULL,
  PRIMARY KEY (scenario, worker)
);
CREATE TABLE phase1c_m31_concurrency.jobs (
  scenario text NOT NULL,
  worker text NOT NULL,
  jobid bigint NOT NULL UNIQUE,
  jobname text NOT NULL UNIQUE,
  PRIMARY KEY (scenario, worker)
);
REVOKE ALL ON phase1c_m31_concurrency.evidence,
  phase1c_m31_concurrency.claims,
  phase1c_m31_concurrency.jobs FROM PUBLIC;

CREATE FUNCTION phase1c_m31_concurrency.signal_key(p_scenario text, p_signal text)
RETURNS bigint LANGUAGE sql IMMUTABLE STRICT
AS $$SELECT pg_catalog.hashtextextended('phase1c-m31:'||p_scenario||':'||p_signal,0)$$;

CREATE FUNCTION phase1c_m31_concurrency.source_id(p_scenario text)
RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE p_scenario
    WHEN 'C1' THEN 'c1310000-3101-4000-8000-000000000001'::uuid
    WHEN 'C2' THEN 'c1310000-3201-4000-8000-000000000001'::uuid
    WHEN 'C3' THEN 'c1310000-3301-4000-8000-000000000001'::uuid
    WHEN 'C4' THEN 'c1310000-3401-4000-8000-000000000001'::uuid
  END
$$;

CREATE FUNCTION phase1c_m31_concurrency.target_id(p_scenario text)
RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE p_scenario
    WHEN 'C1' THEN 'c1310000-3111-4000-8000-000000000001'::uuid
    WHEN 'C2' THEN 'c1310000-3211-4000-8000-000000000001'::uuid
    WHEN 'C3' THEN 'c1310000-3311-4000-8000-000000000001'::uuid
    WHEN 'C4' THEN 'c1310000-3411-4000-8000-000000000001'::uuid
  END
$$;

CREATE FUNCTION phase1c_m31_concurrency.log_event(
  p_scenario text, p_worker text, p_step text, p_sqlstate text,
  p_error text, p_expected text, p_actual text, p_passed boolean,
  p_details jsonb DEFAULT '{}'::jsonb
) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO phase1c_m31_concurrency.evidence(
    scenario,worker,step,backend_pid,sqlstate,error_message,
    expected_result,actual_result,passed,details
  ) VALUES (p_scenario,p_worker,p_step,pg_backend_pid(),p_sqlstate,p_error,
    p_expected,p_actual,p_passed,p_details);
END $$;

CREATE FUNCTION phase1c_m31_concurrency.wait_signal_held(
  p_key bigint, p_timeout interval
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_until timestamptz := clock_timestamp()+p_timeout;
BEGIN
  LOOP
    IF NOT pg_try_advisory_lock(p_key) THEN RETURN true; END IF;
    PERFORM pg_advisory_unlock(p_key);
    IF clock_timestamp() >= v_until THEN RETURN false; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
END $$;

CREATE FUNCTION phase1c_m31_concurrency.wait_signal_free(
  p_key bigint, p_timeout interval
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_until timestamptz := clock_timestamp()+p_timeout;
BEGIN
  LOOP
    IF pg_try_advisory_lock(p_key) THEN
      PERFORM pg_advisory_unlock(p_key); RETURN true;
    END IF;
    IF clock_timestamp() >= v_until THEN RETURN false; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
END $$;

CREATE FUNCTION phase1c_m31_concurrency.observe_blocking(
  p_scenario text, p_waiter text, p_holder_pid integer, p_timeout interval
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_until timestamptz := clock_timestamp()+p_timeout;
  v_waiter_pid integer;
  v_blockers integer[];
  v_state text;
  v_wait_event_type text;
  v_wait_event text;
BEGIN
  LOOP
    SELECT backend_pid INTO v_waiter_pid
    FROM phase1c_m31_concurrency.evidence
    WHERE scenario=p_scenario AND worker=p_waiter AND step='attempt_started'
    ORDER BY id DESC LIMIT 1;
    IF v_waiter_pid IS NOT NULL THEN
      v_blockers := pg_blocking_pids(v_waiter_pid);
      IF p_holder_pid = ANY(v_blockers) THEN
        SELECT state,wait_event_type,wait_event
        INTO v_state,v_wait_event_type,v_wait_event
        FROM pg_catalog.pg_stat_activity WHERE pid=v_waiter_pid;
        RETURN jsonb_build_object('observed',true,'waiter_pid',v_waiter_pid,
          'holder_pid',p_holder_pid,'blocking_pids',v_blockers,
          'state',v_state,'wait_event_type',v_wait_event_type,
          'wait_event',v_wait_event);
      END IF;
    END IF;
    IF clock_timestamp() >= v_until THEN
      RETURN jsonb_build_object('observed',false,'waiter_pid',v_waiter_pid,
        'holder_pid',p_holder_pid,'blocking_pids',coalesce(v_blockers,'{}'::integer[]));
    END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
END $$;

CREATE FUNCTION phase1c_m31_concurrency.final_invariant(p_scenario text)
RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE s uuid:=phase1c_m31_concurrency.source_id(p_scenario);
DECLARE t uuid:=phase1c_m31_concurrency.target_id(p_scenario);
DECLARE trainer uuid:='c1310000-0000-4000-8000-000000000031'::uuid;
DECLARE v boolean;
BEGIN
  IF p_scenario='C1' THEN
    SELECT src.similar_exercise_id=t AND tgt.trainer_id IS NULL AND NOT tgt.is_custom
    INTO v FROM public.exercise_library src
    JOIN public.exercise_library tgt ON tgt.id=t WHERE src.id=s;
  ELSIF p_scenario='C2' THEN
    SELECT src.similar_exercise_id IS NULL AND tgt.trainer_id=trainer AND tgt.is_custom
    INTO v FROM public.exercise_library src
    JOIN public.exercise_library tgt ON tgt.id=t WHERE src.id=s;
  ELSE
    SELECT src.similar_exercise_id IS NULL
      AND NOT EXISTS(SELECT 1 FROM public.exercise_library WHERE id=t)
    INTO v FROM public.exercise_library src WHERE src.id=s;
  END IF;
  RETURN coalesce(v,false) AND NOT EXISTS (
    SELECT 1 FROM public.exercise_library src
    LEFT JOIN public.exercise_library tgt ON tgt.id=src.similar_exercise_id
    WHERE src.similar_exercise_id IS NOT NULL AND NOT (
      src.trainer_id IS NOT NULL AND src.is_custom
      AND src.similar_exercise_id IS DISTINCT FROM src.id
      AND tgt.trainer_id IS NULL AND NOT tgt.is_custom));
END $$;

CREATE PROCEDURE phase1c_m31_concurrency.run_holder(p_scenario text)
LANGUAGE plpgsql AS $$
DECLARE
  v_worker text := CASE WHEN p_scenario IN ('C1','C3') THEN 'A' ELSE 'B' END;
  v_waiter text := CASE WHEN v_worker='A' THEN 'B' ELSE 'A' END;
  v_claimed integer; v_state text; v_message text; v_observation jsonb;
  v_ready bigint:=phase1c_m31_concurrency.signal_key(p_scenario,'holder_ready');
  v_done bigint:=phase1c_m31_concurrency.signal_key(p_scenario,'waiter_done');
  s uuid:=phase1c_m31_concurrency.source_id(p_scenario);
  t uuid:=phase1c_m31_concurrency.target_id(p_scenario);
  trainer uuid:='c1310000-0000-4000-8000-000000000031'::uuid;
BEGIN
  INSERT INTO phase1c_m31_concurrency.claims VALUES(p_scenario,v_worker)
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_claimed=ROW_COUNT;
  COMMIT;
  IF v_claimed=0 THEN RETURN; END IF;

  v_state:=NULL; v_message:=NULL;
  BEGIN
    IF p_scenario IN ('C1','C3') THEN
      UPDATE public.exercise_library SET similar_exercise_id=t WHERE id=s;
    ELSIF p_scenario='C2' THEN
      UPDATE public.exercise_library SET trainer_id=trainer,is_custom=true WHERE id=t;
    ELSIF p_scenario='C4' THEN
      DELETE FROM public.exercise_library WHERE id=t;
    ELSE
      RAISE EXCEPTION 'unknown scenario';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_state=RETURNED_SQLSTATE,v_message=MESSAGE_TEXT;
  END;
  PERFORM phase1c_m31_concurrency.log_event(p_scenario,v_worker,'holder_action',
    v_state,v_message,'success',CASE WHEN v_state IS NULL THEN 'success' ELSE 'error' END,
    v_state IS NULL);
  IF v_state IS NOT NULL THEN COMMIT; RETURN; END IF;

  PERFORM pg_advisory_lock(v_ready);
  v_observation:=phase1c_m31_concurrency.observe_blocking(
    p_scenario,v_waiter,pg_backend_pid(),interval '8 seconds');
  PERFORM phase1c_m31_concurrency.log_event(p_scenario,v_worker,'block_observed',
    NULL,NULL,'waiter blocked by holder',
    CASE WHEN (v_observation->>'observed')::boolean THEN 'blocked' ELSE 'not observed' END,
    coalesce((v_observation->>'observed')::boolean,false),v_observation);

  IF NOT phase1c_m31_concurrency.wait_signal_held(v_done,interval '10 seconds') THEN
    PERFORM phase1c_m31_concurrency.log_event(p_scenario,v_worker,'waiter_done_signal',
      NULL,NULL,'signal held','timeout',false);
    COMMIT; PERFORM pg_advisory_unlock(v_ready); RETURN;
  END IF;
  COMMIT;
  PERFORM pg_advisory_unlock(v_ready);
  PERFORM phase1c_m31_concurrency.log_event(p_scenario,v_worker,'holder_committed',
    NULL,NULL,'committed','committed',true);
  COMMIT;
END $$;

CREATE PROCEDURE phase1c_m31_concurrency.run_waiter(p_scenario text)
LANGUAGE plpgsql AS $$
DECLARE
  v_worker text:=CASE WHEN p_scenario IN ('C1','C3') THEN 'B' ELSE 'A' END;
  v_claimed integer; v_state text; v_message text; v_retry_state text;
  v_retry_message text; v_expected boolean; v_retry_pass boolean;
  v_ready bigint:=phase1c_m31_concurrency.signal_key(p_scenario,'holder_ready');
  v_done bigint:=phase1c_m31_concurrency.signal_key(p_scenario,'waiter_done');
  s uuid:=phase1c_m31_concurrency.source_id(p_scenario);
  t uuid:=phase1c_m31_concurrency.target_id(p_scenario);
  trainer uuid:='c1310000-0000-4000-8000-000000000031'::uuid;
  generic text:='Similar exercise relationship violates canonical target integrity';
BEGIN
  INSERT INTO phase1c_m31_concurrency.claims VALUES(p_scenario,v_worker)
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_claimed=ROW_COUNT;
  COMMIT;
  IF v_claimed=0 THEN RETURN; END IF;

  IF NOT phase1c_m31_concurrency.wait_signal_held(v_ready,interval '10 seconds') THEN
    PERFORM phase1c_m31_concurrency.log_event(p_scenario,v_worker,'holder_ready',
      NULL,NULL,'signal held','timeout',false); COMMIT; RETURN;
  END IF;
  PERFORM phase1c_m31_concurrency.log_event(p_scenario,v_worker,'attempt_started',
    NULL,NULL,'conflicting statement starts','started',true);
  COMMIT;

  PERFORM set_config('lock_timeout','6s',true);
  v_state:=NULL; v_message:=NULL;
  BEGIN
    IF p_scenario='C1' THEN
      UPDATE public.exercise_library SET trainer_id=trainer,is_custom=true WHERE id=t;
    ELSIF p_scenario='C2' THEN
      UPDATE public.exercise_library SET similar_exercise_id=t WHERE id=s;
    ELSIF p_scenario='C3' THEN
      DELETE FROM public.exercise_library WHERE id=t;
    ELSIF p_scenario='C4' THEN
      UPDATE public.exercise_library SET similar_exercise_id=t WHERE id=s;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_state=RETURNED_SQLSTATE,v_message=MESSAGE_TEXT;
  END;
  v_expected:=coalesce(
    v_state='55P03' OR (p_scenario='C3' AND v_state='40P01'), false
  );
  PERFORM phase1c_m31_concurrency.log_event(p_scenario,v_worker,'conflict_result',
    v_state,v_message,CASE WHEN p_scenario='C3' THEN '55P03 or 40P01' ELSE '55P03' END,
    coalesce(v_state,'success'),v_expected);
  PERFORM pg_advisory_lock(v_done);
  COMMIT;

  IF NOT phase1c_m31_concurrency.wait_signal_free(v_ready,interval '10 seconds') THEN
    PERFORM phase1c_m31_concurrency.log_event(p_scenario,v_worker,'holder_release',
      NULL,NULL,'holder releases','timeout',false);
    COMMIT; PERFORM pg_advisory_unlock(v_done); RETURN;
  END IF;
  PERFORM pg_advisory_unlock(v_done);

  v_retry_state:=NULL; v_retry_message:=NULL;
  BEGIN
    IF p_scenario='C1' THEN
      UPDATE public.exercise_library SET trainer_id=trainer,is_custom=true WHERE id=t;
    ELSIF p_scenario='C2' OR p_scenario='C4' THEN
      UPDATE public.exercise_library SET similar_exercise_id=t WHERE id=s;
    ELSIF p_scenario='C3' THEN
      DELETE FROM public.exercise_library WHERE id=t;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_retry_state=RETURNED_SQLSTATE,
      v_retry_message=MESSAGE_TEXT;
  END;
  IF p_scenario='C3' THEN
    v_retry_pass:=coalesce(v_retry_state IS NULL
      AND (SELECT similar_exercise_id IS NULL FROM public.exercise_library WHERE id=s)
      AND NOT EXISTS(SELECT 1 FROM public.exercise_library WHERE id=t), false);
  ELSE
    v_retry_pass:=coalesce(v_retry_state='23514' AND v_retry_message=generic
      AND position(t::text in coalesce(v_retry_message,''))=0
      AND position(trainer::text in coalesce(v_retry_message,''))=0
      AND position('owner' in lower(coalesce(v_retry_message,'')))=0
      AND position('trainer' in lower(coalesce(v_retry_message,'')))=0, false);
  END IF;
  PERFORM phase1c_m31_concurrency.log_event(p_scenario,v_worker,'retry_result',
    v_retry_state,v_retry_message,
    CASE WHEN p_scenario='C3' THEN 'success + FK SET NULL' ELSE 'generic 23514' END,
    CASE WHEN v_retry_state IS NULL THEN 'success' ELSE v_retry_state END,v_retry_pass);
  COMMIT;

  PERFORM phase1c_m31_concurrency.log_event(p_scenario,v_worker,'final_invariant',
    NULL,NULL,'valid committed state',
    CASE WHEN phase1c_m31_concurrency.final_invariant(p_scenario) THEN 'valid' ELSE 'invalid' END,
    phase1c_m31_concurrency.final_invariant(p_scenario));
  COMMIT;
END $$;

CREATE FUNCTION phase1c_m31_concurrency.scenario_pass(p_scenario text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce((
    count(DISTINCT backend_pid) FILTER (WHERE worker IN ('A','B')) = 2
    AND count(DISTINCT worker) FILTER (WHERE worker IN ('A','B')) = 2
    AND NOT EXISTS (
      SELECT 1
      FROM phase1c_m31_concurrency.evidence worker_evidence
      WHERE worker_evidence.scenario=p_scenario
        AND worker_evidence.worker IN ('A','B')
      GROUP BY worker_evidence.worker
      HAVING count(DISTINCT worker_evidence.backend_pid)<>1
    )
    AND NOT EXISTS (
      SELECT 1
      FROM phase1c_m31_concurrency.evidence worker_evidence
      CROSS JOIN phase1c_m31_concurrency.evidence controller_evidence
      WHERE worker_evidence.scenario=p_scenario
        AND worker_evidence.worker IN ('A','B')
        AND controller_evidence.scenario=p_scenario
        AND controller_evidence.worker='CONTROL'
        AND controller_evidence.step='launch'
        AND worker_evidence.backend_pid=controller_evidence.backend_pid
    )
    AND bool_and(passed) FILTER (WHERE step IN (
      'holder_action','block_observed','attempt_started','conflict_result',
      'holder_committed','retry_result','final_invariant'))
    AND count(*) FILTER (WHERE step='holder_action')=1
    AND count(*) FILTER (WHERE step='block_observed')=1
    AND count(*) FILTER (WHERE step='attempt_started')=1
    AND count(*) FILTER (WHERE step='conflict_result')=1
    AND count(*) FILTER (WHERE step='holder_committed')=1
    AND count(*) FILTER (WHERE step='retry_result')=1
    AND count(*) FILTER (WHERE step='final_invariant')=1
  ), false)
  FROM phase1c_m31_concurrency.evidence WHERE scenario=p_scenario
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA phase1c_m31_concurrency FROM PUBLIC;

INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('c1310000-0000-4000-8000-000000000031',
  'phase1c-31-concurrency@coachflow.test','{}'::jsonb);

INSERT INTO public.exercise_library(id,trainer_id,name,is_custom,is_archived)
SELECT phase1c_m31_concurrency.target_id(s),NULL,
  'Migration 31 concurrency target '||s,false,false
FROM unnest(ARRAY['C1','C2','C3','C4']) AS fixture(s);

INSERT INTO public.exercise_library(id,trainer_id,name,is_custom,is_archived,similar_exercise_id)
SELECT phase1c_m31_concurrency.source_id(s),
  'c1310000-0000-4000-8000-000000000031'::uuid,
  'Migration 31 concurrency source '||s,true,false,NULL
FROM unnest(ARRAY['C1','C2','C3','C4']) AS fixture(s);

COMMIT;

SELECT
  (SELECT count(*) FROM public.exercise_library WHERE id::text LIKE 'c1310000-%') AS exercise_fixtures,
  (SELECT count(*) FROM auth.users WHERE id::text LIKE 'c1310000-%') AS auth_fixtures,
  ((SELECT count(*) FROM public.trainer_profiles WHERE id::text LIKE 'c1310000-%')
    + (SELECT count(*) FROM public.user_roles WHERE user_id::text LIKE 'c1310000-%'))
    AS derived_auth_fixtures,
  (SELECT count(*) FROM cron.job) AS cron_jobs,
  'STOP: inspect 8/1/2/0, then run 03_run_c1.sql'::text AS next_action;
