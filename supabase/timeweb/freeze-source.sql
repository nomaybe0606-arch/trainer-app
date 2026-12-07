-- FUTURE CUTOVER ONLY. NOT a schema migration; never run during preparation.
-- Pause AI/new requests and let existing operations settle FIRST. Blocks every writer,
-- including APK/direct REST/Auth/service-role, while retaining read-only export access.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE SCHEMA IF NOT EXISTS coachflow_migration_control;
REVOKE ALL ON SCHEMA coachflow_migration_control FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE IF NOT EXISTS coachflow_migration_control.source_freeze(at timestamptz NOT NULL DEFAULT now());
CREATE OR REPLACE FUNCTION coachflow_migration_control.reject_source_writes() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$BEGIN
 RAISE EXCEPTION 'CoachFlow migration maintenance: writes are paused' USING ERRCODE='55000';
END$$;
REVOKE ALL ON FUNCTION coachflow_migration_control.reject_source_writes() FROM PUBLIC,anon,authenticated,service_role;
DO $$DECLARE t record;BEGIN
 IF EXISTS(SELECT 1 FROM public.coachflow_ai_locks WHERE until_at>clock_timestamp()) OR
 EXISTS(SELECT 1 FROM public.coachflow_ai_operations WHERE value->>'status' IN('pending','running')) THEN
  RAISE EXCEPTION 'AI operations must settle before freezing; never replay a paid call';
 END IF;
 -- Cloud protects its unused vector-bucket metadata against application DDL.
 -- This app does not use it; never waive protection for existing vector data.
 IF EXISTS(SELECT 1 FROM storage.buckets_vectors) OR EXISTS(SELECT 1 FROM storage.vector_indexes) THEN
  RAISE EXCEPTION 'Nonempty protected vector storage requires a separate freeze procedure';
 END IF;
 FOR t IN SELECT n.nspname schema_name,c.relname table_name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN('public','coachflow_private','auth','storage') AND c.relkind='r'
 -- Cloud owns these internal version ledgers and forbids application triggers.
 -- They are archived, but intentionally never overwrite target service versions.
 AND (n.nspname,c.relname) NOT IN(('auth','schema_migrations'),('storage','migrations'),('storage','buckets_vectors'),('storage','vector_indexes')) ORDER BY 1,2 LOOP
  EXECUTE format('CREATE TRIGGER cf_transfer_freeze BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON %I.%I FOR EACH STATEMENT EXECUTE FUNCTION coachflow_migration_control.reject_source_writes()',t.schema_name,t.table_name);
 END LOOP;
END$$;
INSERT INTO coachflow_migration_control.source_freeze DEFAULT VALUES;
COMMIT;
