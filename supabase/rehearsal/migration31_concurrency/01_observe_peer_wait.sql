/* Replace both occurrences of 12345 with the peer PID before execution. */

SELECT
  activity.pid,
  activity.usename,
  activity.application_name,
  activity.state,
  activity.wait_event_type,
  activity.wait_event,
  pg_catalog.pg_blocking_pids(activity.pid) AS blocking_pids,
  clock_timestamp() AS observed_at
FROM pg_catalog.pg_stat_activity AS activity
WHERE activity.pid = 12345;

SELECT
  lock_row.pid,
  lock_row.locktype,
  lock_row.mode,
  lock_row.granted,
  lock_row.relation::regclass AS relation
FROM pg_catalog.pg_locks AS lock_row
WHERE lock_row.pid IN (
  pg_backend_pid(),
  12345
)
ORDER BY lock_row.pid, lock_row.granted, lock_row.locktype, lock_row.mode;
