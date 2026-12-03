-- FUTURE CUTOVER/ROLLBACK ONLY. Do not reopen an old source after target writes!
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$DECLARE t record;BEGIN
 FOR t IN SELECT n.nspname schema_name,c.relname table_name FROM pg_trigger tr JOIN pg_class c ON c.oid=tr.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE tr.tgname='cf_transfer_freeze' AND tr.tgfoid=to_regprocedure('coachflow_migration_control.reject_source_writes()') LOOP
  EXECUTE format('DROP TRIGGER cf_transfer_freeze ON %I.%I',t.schema_name,t.table_name);
 END LOOP;
END$$;
DELETE FROM coachflow_migration_control.source_freeze;
DROP FUNCTION coachflow_migration_control.reject_source_writes();
COMMIT;
