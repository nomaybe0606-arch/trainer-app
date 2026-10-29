-- OPERATOR-ONLY preparation. Not a migration; no production execution authorized.
-- Verify project identity outside SQL: production hcmkxgdavtxeeekvucis; rehearsal ONLY njoazsdgeehxvaieyodw.
BEGIN;SET LOCAL lock_timeout='5s';CREATE OR REPLACE FUNCTION public.coachflow_release_20261029_gate() RETURNS void LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $cf_gate$ BEGIN RETURN; END $cf_gate$; ALTER ROLE authenticator RESET pgrst.db_pre_request;NOTIFY pgrst,'reload config';NOTIFY pgrst,'reload schema';COMMIT;
