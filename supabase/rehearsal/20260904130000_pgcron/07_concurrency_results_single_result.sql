/*
  Migration 31 C1-C4 evidence: one read-only SQL Editor result set.

  Run only on disposable DELETE-ME-CoachFlow-Rehearsal
  (wawvjwniavdmnzyozlbj). Production hcmkxgdavtxeeekvucis is forbidden.

  This statement reads committed qualification/application/catalog state only.
  It does not change fixtures, jobs, helper objects, pg_cron, or application data.

  Supersedes the over-strict cron-run gate in SHA-256
  c5a7c81c40f67c4c29a5a408c7dbd07327d31dc4844c80160da9377b2c4d362d.
  Required runs are correlated to the PIDs that emitted worker evidence.
  Recurring claim no-ops and an unschedule cancellation that never acquired a
  backend PID are reported but are not treated as required-worker failures.
*/
WITH scenarios(scenario, holder_worker) AS (
  VALUES
    ('C1'::text, 'A'::text),
    ('C2', 'B'),
    ('C3', 'A'),
    ('C4', 'B')
), invalid_similarity AS (
  SELECT count(*)::bigint AS invalid_count
  FROM public.exercise_library AS source
  LEFT JOIN public.exercise_library AS target
    ON target.id = source.similar_exercise_id
  WHERE source.similar_exercise_id IS NOT NULL
    AND (
      source.trainer_id IS NOT NULL
      AND source.is_custom
      AND source.similar_exercise_id IS DISTINCT FROM source.id
      AND target.trainer_id IS NULL
      AND NOT target.is_custom
    ) IS NOT TRUE
), fixture_state AS (
  SELECT
    (SELECT count(*)::bigint
     FROM public.exercise_library
     WHERE id::text LIKE 'c1310000-%') AS exercise_count,
    (SELECT count(*)::bigint
     FROM public.exercise_library
     WHERE id IN (
       'c1310000-3101-4000-8000-000000000001',
       'c1310000-3111-4000-8000-000000000001',
       'c1310000-3201-4000-8000-000000000001',
       'c1310000-3211-4000-8000-000000000001',
       'c1310000-3301-4000-8000-000000000001',
       'c1310000-3401-4000-8000-000000000001'
     )) AS expected_exercise_count,
    (SELECT count(*)::bigint
     FROM auth.users
     WHERE id = 'c1310000-0000-4000-8000-000000000031') AS auth_count,
    (SELECT count(*)::bigint
     FROM public.trainer_profiles
     WHERE id = 'c1310000-0000-4000-8000-000000000031') AS profile_count,
    (SELECT count(*)::bigint
     FROM public.user_roles
     WHERE user_id = 'c1310000-0000-4000-8000-000000000031') AS role_count,
    (SELECT count(*)::bigint
     FROM cron.job
     WHERE jobname LIKE 'phase1c_m31_%') AS active_job_count
), scenario_state AS (
  SELECT
    scenario.scenario,
    phase1c_m31_concurrency.scenario_pass(scenario.scenario)
      AS scenario_pass,
    phase1c_m31_concurrency.final_invariant(scenario.scenario)
      AS committed_invariant_valid,
    (SELECT count(DISTINCT evidence.backend_pid)::bigint
     FROM phase1c_m31_concurrency.evidence AS evidence
     WHERE evidence.scenario = scenario.scenario
       AND evidence.worker IN ('A', 'B')) AS worker_pid_count,
    (SELECT min(evidence.backend_pid)
     FROM phase1c_m31_concurrency.evidence AS evidence
     WHERE evidence.scenario = scenario.scenario
       AND evidence.worker = 'A') AS worker_a_pid,
    (SELECT min(evidence.backend_pid)
     FROM phase1c_m31_concurrency.evidence AS evidence
     WHERE evidence.scenario = scenario.scenario
       AND evidence.worker = 'B') AS worker_b_pid,
    (SELECT min(evidence.backend_pid)
     FROM phase1c_m31_concurrency.evidence AS evidence
     WHERE evidence.scenario = scenario.scenario
       AND evidence.worker = 'CONTROL'
       AND evidence.step = 'launch') AS controller_pid,
    (
      (SELECT count(DISTINCT evidence.worker)
       FROM phase1c_m31_concurrency.evidence AS evidence
       WHERE evidence.scenario = scenario.scenario
         AND evidence.worker IN ('A', 'B')) = 2
      AND
      (SELECT count(DISTINCT evidence.backend_pid)
       FROM phase1c_m31_concurrency.evidence AS evidence
       WHERE evidence.scenario = scenario.scenario
         AND evidence.worker IN ('A', 'B')) = 2
      AND NOT EXISTS (
        SELECT 1
        FROM phase1c_m31_concurrency.evidence AS evidence
        WHERE evidence.scenario = scenario.scenario
          AND evidence.worker IN ('A', 'B')
        GROUP BY evidence.worker
        HAVING count(DISTINCT evidence.backend_pid) <> 1
      )
      AND NOT EXISTS (
        SELECT 1
        FROM phase1c_m31_concurrency.evidence AS worker_evidence
        JOIN phase1c_m31_concurrency.evidence AS controller_evidence
          ON controller_evidence.scenario = worker_evidence.scenario
         AND controller_evidence.worker = 'CONTROL'
         AND controller_evidence.step = 'launch'
         AND controller_evidence.backend_pid = worker_evidence.backend_pid
        WHERE worker_evidence.scenario = scenario.scenario
          AND worker_evidence.worker IN ('A', 'B')
      )
    ) AS pid_distinctness_pass,
    coalesce((
      SELECT count(*) = 1
        AND bool_and(
          evidence.passed
          AND evidence.details->>'observed' = 'true'
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(
              coalesce(evidence.details->'blocking_pids', '[]'::jsonb)
            ) AS blocker(pid)
            WHERE blocker.pid::integer = (
              SELECT min(holder.backend_pid)
              FROM phase1c_m31_concurrency.evidence AS holder
              WHERE holder.scenario = scenario.scenario
                AND holder.worker = scenario.holder_worker
            )
          )
        )
      FROM phase1c_m31_concurrency.evidence AS evidence
      WHERE evidence.scenario = scenario.scenario
        AND evidence.step = 'block_observed'
    ), false) AS blocking_evidence_pass,
    (SELECT max(evidence.sqlstate)
     FROM phase1c_m31_concurrency.evidence AS evidence
     WHERE evidence.scenario = scenario.scenario
       AND evidence.step = 'conflict_result') AS conflict_sqlstate,
    coalesce((
      SELECT count(*) = 1
        AND bool_and(
          evidence.passed
          AND (
            evidence.sqlstate = '55P03'
            OR (scenario.scenario = 'C3' AND evidence.sqlstate = '40P01')
          )
        )
      FROM phase1c_m31_concurrency.evidence AS evidence
      WHERE evidence.scenario = scenario.scenario
        AND evidence.step = 'conflict_result'
    ), false) AS expected_conflict_evidence_pass,
    (SELECT max(evidence.sqlstate)
     FROM phase1c_m31_concurrency.evidence AS evidence
     WHERE evidence.scenario = scenario.scenario
       AND evidence.step = 'retry_result') AS retry_sqlstate,
    (SELECT max(evidence.error_message)
     FROM phase1c_m31_concurrency.evidence AS evidence
     WHERE evidence.scenario = scenario.scenario
       AND evidence.step = 'retry_result') AS retry_error_message,
    coalesce((
      SELECT count(*) = 1
        AND bool_and(
          evidence.passed
          AND CASE
            WHEN scenario.scenario = 'C3' THEN
              evidence.sqlstate IS NULL
              AND evidence.actual_result = 'success'
            ELSE
              evidence.sqlstate = '23514'
              AND evidence.error_message =
                'Similar exercise relationship violates canonical target integrity'
              AND position(
                phase1c_m31_concurrency.target_id(scenario.scenario)::text
                IN coalesce(evidence.error_message, '')
              ) = 0
              AND position(
                'c1310000-0000-4000-8000-000000000031'
                IN coalesce(evidence.error_message, '')
              ) = 0
              AND position('owner' IN lower(
                coalesce(evidence.error_message, ''))) = 0
              AND position('trainer' IN lower(
                coalesce(evidence.error_message, ''))) = 0
          END
        )
      FROM phase1c_m31_concurrency.evidence AS evidence
      WHERE evidence.scenario = scenario.scenario
        AND evidence.step = 'retry_result'
    ), false) AS expected_retry_evidence_pass,
    (SELECT count(*)::bigint
     FROM phase1c_m31_concurrency.jobs AS jobs
     JOIN cron.job_run_details AS run ON run.jobid = jobs.jobid
     WHERE jobs.scenario = scenario.scenario
       AND run.job_pid = (
         SELECT min(evidence.backend_pid)
         FROM phase1c_m31_concurrency.evidence AS evidence
         WHERE evidence.scenario = scenario.scenario
           AND evidence.worker = jobs.worker
       )) AS required_cron_run_count,
    (SELECT count(*)::bigint
     FROM phase1c_m31_concurrency.jobs AS jobs
     JOIN cron.job_run_details AS run ON run.jobid = jobs.jobid
     WHERE jobs.scenario = scenario.scenario
       AND run.job_pid IS DISTINCT FROM (
         SELECT min(evidence.backend_pid)
         FROM phase1c_m31_concurrency.evidence AS evidence
         WHERE evidence.scenario = scenario.scenario
           AND evidence.worker = jobs.worker
       )) AS auxiliary_cron_run_count,
    coalesce((
      SELECT count(*) = 2
        AND count(DISTINCT jobs.worker) = 2
        AND bool_and(
          (SELECT count(*)
           FROM cron.job_run_details AS required_run
           WHERE required_run.jobid = jobs.jobid
             AND required_run.job_pid = (
               SELECT min(evidence.backend_pid)
               FROM phase1c_m31_concurrency.evidence AS evidence
               WHERE evidence.scenario = scenario.scenario
                 AND evidence.worker = jobs.worker
             )
             AND required_run.status = 'succeeded'
             AND required_run.return_message = 'CALL'
             AND required_run.start_time <= (
               SELECT min(evidence.recorded_at)
               FROM phase1c_m31_concurrency.evidence AS evidence
               WHERE evidence.scenario = scenario.scenario
                 AND evidence.worker = jobs.worker
             )
             AND required_run.end_time >= (
               SELECT max(evidence.recorded_at)
               FROM phase1c_m31_concurrency.evidence AS evidence
               WHERE evidence.scenario = scenario.scenario
                 AND evidence.worker = jobs.worker
             )) = 1
          AND NOT EXISTS (
            SELECT 1
            FROM cron.job_run_details AS required_failure
            WHERE required_failure.jobid = jobs.jobid
              AND required_failure.job_pid = (
                SELECT min(evidence.backend_pid)
                FROM phase1c_m31_concurrency.evidence AS evidence
                WHERE evidence.scenario = scenario.scenario
                  AND evidence.worker = jobs.worker
              )
              AND required_failure.status <> 'succeeded'
          )
        )
        AND NOT EXISTS (
          SELECT 1
          FROM phase1c_m31_concurrency.jobs AS auxiliary_job
          JOIN cron.job_run_details AS auxiliary_run
            ON auxiliary_run.jobid = auxiliary_job.jobid
          WHERE auxiliary_job.scenario = scenario.scenario
            AND auxiliary_run.job_pid IS DISTINCT FROM (
              SELECT min(evidence.backend_pid)
              FROM phase1c_m31_concurrency.evidence AS evidence
              WHERE evidence.scenario = scenario.scenario
                AND evidence.worker = auxiliary_job.worker
            )
            AND NOT (
              (
                auxiliary_run.status = 'succeeded'
                AND auxiliary_run.job_pid IS NOT NULL
                AND auxiliary_run.return_message = 'CALL'
                AND NOT EXISTS (
                  SELECT 1
                  FROM phase1c_m31_concurrency.evidence AS auxiliary_evidence
                  WHERE auxiliary_evidence.scenario = scenario.scenario
                    AND auxiliary_evidence.backend_pid = auxiliary_run.job_pid
                )
              )
              OR
              (
                auxiliary_run.status = 'failed'
                AND auxiliary_run.job_pid IS NULL
                AND auxiliary_run.return_message = 'job canceled'
                AND auxiliary_run.start_time >= (
                  SELECT max(evidence.recorded_at)
                  FROM phase1c_m31_concurrency.evidence AS evidence
                  WHERE evidence.scenario = scenario.scenario
                    AND evidence.worker IN ('A', 'B')
                )
                AND auxiliary_run.end_time >= (
                  SELECT max(evidence.recorded_at)
                  FROM phase1c_m31_concurrency.evidence AS evidence
                  WHERE evidence.scenario = scenario.scenario
                    AND evidence.worker = 'CONTROL'
                    AND evidence.step = 'launch_complete'
                )
                AND auxiliary_run.end_time <= (
                  SELECT max(evidence.recorded_at) + interval '1 second'
                  FROM phase1c_m31_concurrency.evidence AS evidence
                  WHERE evidence.scenario = scenario.scenario
                    AND evidence.worker = 'CONTROL'
                    AND evidence.step = 'launch_complete'
                )
              )
            )
        )
      FROM phase1c_m31_concurrency.jobs AS jobs
      WHERE jobs.scenario = scenario.scenario
    ), false) AS cron_run_evidence_pass,
    (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'worker', evidence.worker,
      'step', evidence.step,
      'pid', evidence.backend_pid,
      'at', evidence.recorded_at,
      'sqlstate', evidence.sqlstate,
      'message', evidence.error_message,
      'expected', evidence.expected_result,
      'actual', evidence.actual_result,
      'passed', evidence.passed,
      'details', evidence.details
    ) ORDER BY evidence.id), '[]'::jsonb)
     FROM phase1c_m31_concurrency.evidence AS evidence
     WHERE evidence.scenario = scenario.scenario) AS evidence,
    (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'worker', jobs.worker,
      'jobid', run.jobid,
      'runid', run.runid,
      'job_pid', run.job_pid,
      'status', run.status,
      'return_message', run.return_message,
      'start_time', run.start_time,
      'end_time', run.end_time
    ) ORDER BY run.runid), '[]'::jsonb)
     FROM phase1c_m31_concurrency.jobs AS jobs
     JOIN cron.job_run_details AS run ON run.jobid = jobs.jobid
     WHERE jobs.scenario = scenario.scenario) AS cron_runs
  FROM scenarios AS scenario
), evaluated AS (
  SELECT
    state.*,
    (
      state.scenario_pass
      AND state.committed_invariant_valid
      AND state.worker_pid_count = 2
      AND state.pid_distinctness_pass
      AND state.blocking_evidence_pass
      AND state.expected_conflict_evidence_pass
      AND state.expected_retry_evidence_pass
      AND state.cron_run_evidence_pass
    ) AS scenario_evidence_pass
  FROM scenario_state AS state
), global_state AS (
  SELECT
    invalid.invalid_count AS invalid_similarity_count,
    fixtures.exercise_count,
    fixtures.expected_exercise_count,
    fixtures.auth_count,
    fixtures.profile_count,
    fixtures.role_count,
    fixtures.active_job_count,
    (
      fixtures.exercise_count = 6
      AND fixtures.expected_exercise_count = 6
      AND fixtures.auth_count = 1
      AND fixtures.profile_count = 1
      AND fixtures.role_count = 1
      AND fixtures.active_job_count = 0
    ) AS fixture_state_expected_before_cleanup,
    invalid.invalid_count = 0
      AND bool_and(evaluated.scenario_evidence_pass)
      AND fixtures.exercise_count = 6
      AND fixtures.expected_exercise_count = 6
      AND fixtures.auth_count = 1
      AND fixtures.profile_count = 1
      AND fixtures.role_count = 1
      AND fixtures.active_job_count = 0
      AS overall_concurrency_pass
  FROM invalid_similarity AS invalid
  CROSS JOIN fixture_state AS fixtures
  CROSS JOIN evaluated
  GROUP BY
    invalid.invalid_count,
    fixtures.exercise_count,
    fixtures.expected_exercise_count,
    fixtures.auth_count,
    fixtures.profile_count,
    fixtures.role_count,
    fixtures.active_job_count
)
SELECT
  evaluated.scenario,
  evaluated.scenario_pass,
  evaluated.committed_invariant_valid,
  evaluated.worker_pid_count,
  evaluated.worker_a_pid,
  evaluated.worker_b_pid,
  evaluated.controller_pid,
  evaluated.pid_distinctness_pass,
  evaluated.blocking_evidence_pass,
  evaluated.conflict_sqlstate,
  evaluated.expected_conflict_evidence_pass,
  evaluated.retry_sqlstate,
  evaluated.retry_error_message,
  evaluated.expected_retry_evidence_pass,
  evaluated.required_cron_run_count,
  evaluated.auxiliary_cron_run_count,
  evaluated.cron_run_evidence_pass,
  evaluated.scenario_evidence_pass,
  global.invalid_similarity_count,
  jsonb_build_object(
    'exercise_rows', global.exercise_count,
    'expected_exercise_rows', global.expected_exercise_count,
    'auth_users', global.auth_count,
    'trainer_profiles', global.profile_count,
    'user_roles', global.role_count,
    'scheduled_qualification_jobs', global.active_job_count
  ) AS fixture_state_before_cleanup,
  global.fixture_state_expected_before_cleanup,
  global.overall_concurrency_pass,
  evaluated.evidence,
  evaluated.cron_runs
FROM evaluated
CROSS JOIN global_state AS global
ORDER BY evaluated.scenario;
