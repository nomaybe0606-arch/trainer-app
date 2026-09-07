/* C3 only: assignment -> target deletion. 40P01 accepted only here. */
BEGIN;
DO $$BEGIN
  IF NOT phase1c_m31_concurrency.scenario_pass('C1')
     OR NOT phase1c_m31_concurrency.scenario_pass('C2')
     OR EXISTS(SELECT 1 FROM phase1c_m31_concurrency.evidence WHERE scenario='C3')
     OR EXISTS(SELECT 1 FROM phase1c_m31_concurrency.jobs WHERE scenario='C3') THEN
    RAISE EXCEPTION 'STOP: prior scenario not PASS or C3 already started';
  END IF;
END$$;
SELECT phase1c_m31_concurrency.log_event('C3','CONTROL','launch',NULL,NULL,
  'two independent cron workers','scheduled',true,
  jsonb_build_object('controller_pid',pg_backend_pid()));
WITH scheduled(worker,jobname,jobid) AS (
  VALUES
    ('A','phase1c_m31_c3_a',cron.schedule('phase1c_m31_c3_a','1 second',
      'CALL phase1c_m31_concurrency.run_holder(''C3'')')),
    ('B','phase1c_m31_c3_b',cron.schedule('phase1c_m31_c3_b','1 second',
      'CALL phase1c_m31_concurrency.run_waiter(''C3'')'))
)
INSERT INTO phase1c_m31_concurrency.jobs(scenario,worker,jobname,jobid)
SELECT 'C3',worker,jobname,jobid FROM scheduled;
COMMIT;
BEGIN;
DO $wait$
DECLARE until_at timestamptz:=clock_timestamp()+interval '45 seconds';
BEGIN
  LOOP
    EXIT WHEN EXISTS(SELECT 1 FROM phase1c_m31_concurrency.evidence WHERE scenario='C3' AND step='final_invariant')
      AND EXISTS(SELECT 1 FROM phase1c_m31_concurrency.evidence WHERE scenario='C3' AND step='holder_committed');
    EXIT WHEN clock_timestamp()>=until_at;
    PERFORM pg_sleep(0.1);
  END LOOP;
  PERFORM cron.unschedule(q.jobid) FROM phase1c_m31_concurrency.jobs q
  WHERE q.scenario='C3' AND EXISTS(SELECT 1 FROM cron.job j WHERE j.jobid=q.jobid);
END $wait$;
COMMIT;
BEGIN;
SELECT phase1c_m31_concurrency.log_event('C3','CONTROL','launch_complete',NULL,NULL,
  'workers completed before timeout',
  CASE WHEN phase1c_m31_concurrency.scenario_pass('C3') THEN 'PASS' ELSE 'FAIL' END,
  phase1c_m31_concurrency.scenario_pass('C3'));
COMMIT;
SELECT scenario,worker,step,backend_pid,recorded_at,sqlstate,error_message,
  expected_result,actual_result,passed,details
FROM phase1c_m31_concurrency.evidence WHERE scenario='C3' ORDER BY id;
SELECT phase1c_m31_concurrency.scenario_pass('C3') AS scenario_pass,
  phase1c_m31_concurrency.final_invariant('C3') AS committed_invariant_valid,
  count(DISTINCT backend_pid) FILTER (WHERE worker IN ('A','B')) AS worker_pid_count,
  'STOP; run C4 only if true/true/2'::text AS next_action
FROM phase1c_m31_concurrency.evidence WHERE scenario='C3';
