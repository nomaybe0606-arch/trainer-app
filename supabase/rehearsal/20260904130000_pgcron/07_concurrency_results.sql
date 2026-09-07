/* Read-only final C1-C4 evidence. Export/save before cleanup. */
WITH scenarios(scenario) AS (VALUES ('C1'::text),('C2'),('C3'),('C4')),
result AS (
  SELECT s.scenario,
    phase1c_m31_concurrency.scenario_pass(s.scenario) AS passed,
    phase1c_m31_concurrency.final_invariant(s.scenario) AS invariant_valid,
    (SELECT count(DISTINCT backend_pid) FROM phase1c_m31_concurrency.evidence e
      WHERE e.scenario=s.scenario AND e.worker IN ('A','B')) AS worker_pid_count,
    (SELECT jsonb_agg(jsonb_build_object(
      'worker',worker,'step',step,'pid',backend_pid,'at',recorded_at,
      'sqlstate',sqlstate,'message',error_message,'expected',expected_result,
      'actual',actual_result,'passed',passed,'details',details) ORDER BY id)
     FROM phase1c_m31_concurrency.evidence e WHERE e.scenario=s.scenario) AS evidence,
    (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'worker',j.worker,'jobid',r.jobid,'runid',r.runid,'job_pid',r.job_pid,
      'status',r.status,'return_message',r.return_message,
      'start_time',r.start_time,'end_time',r.end_time)
      ORDER BY r.runid),'[]'::jsonb)
     FROM phase1c_m31_concurrency.jobs j
     JOIN cron.job_run_details r ON r.jobid=j.jobid
     WHERE j.scenario=s.scenario) AS cron_runs
  FROM scenarios s
)
SELECT scenario,passed,invariant_valid,worker_pid_count,evidence,cron_runs,
  bool_and(passed AND invariant_valid AND worker_pid_count=2) OVER() AS concurrency_all_passed
FROM result ORDER BY scenario;

SELECT count(*)::bigint AS invalid_similarity_count
FROM public.exercise_library src
LEFT JOIN public.exercise_library tgt ON tgt.id=src.similar_exercise_id
WHERE src.similar_exercise_id IS NOT NULL AND NOT (
  src.trainer_id IS NOT NULL AND src.is_custom
  AND src.similar_exercise_id IS DISTINCT FROM src.id
  AND tgt.trainer_id IS NULL AND NOT tgt.is_custom);

/* STOP: save full output. Run 08 only after evidence is saved. */
