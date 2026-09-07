SELECT pg_catalog.set_config(
  'application_name', 'phase1c-m31-concurrency-B', false
) AS application_name;

SELECT
  'B'::text AS session_label,
  current_database() AS current_database,
  current_user AS current_user,
  pg_backend_pid() AS backend_pid,
  pg_catalog.current_setting('application_name') AS application_name,
  pg_catalog.inet_server_addr() AS server_address,
  pg_catalog.inet_server_port() AS server_port;

