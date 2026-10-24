-- HOLD: prepared only, never executed on production. Requires separate cutover approval.
-- Run the entire file in one transaction only after verified backup/restore and closed old clients.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
LOCK TABLE supabase_migrations.schema_migrations IN EXCLUSIVE MODE;
DO $cf_preflight$
BEGIN
 IF (SELECT array_agg(version::text ORDER BY version) FROM supabase_migrations.schema_migrations)
    IS DISTINCT FROM ARRAY['20260526000000','20260526143855','20260526145349','20260526200005','20260527214335','20260606124401','20260630120000','20260630123000','20260701090000','20260704120000','20260705130000','20260705143000','20260705160000','20260706120000','20260706121000','20260707190000','20260710160000','20260713120000','20260716120000','20260716130000','20260716131000','20260718120000','20260723120000','20260729120000','20260809120000','20260809150000','20260809170000','20260812120000','20260813120000','20260904120000','20260904130000','20260906120000','20260908120000','20260910120000','20260914120000']::text[] THEN RAISE EXCEPTION 'Expected exact M1-M35 ledger; stop without repair or replay'; END IF;
 IF to_regclass('public.trainer_entitlements') IS NOT NULL OR to_regnamespace('coachflow_private') IS NOT NULL THEN RAISE EXCEPTION 'Trial objects already present; inspect drift'; END IF;
 IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id='2e4e401d-e804-438e-ad89-40d616e3dda4'::uuid AND lower(email)='vlad06062001@mail.ru') THEN RAISE EXCEPTION 'Expected beta owner identity changed; stop'; END IF;
END $cf_preflight$;

-- Exact canonical migration: 20261010120000_pro_trial_entitlements.sql
-- M36. Add server-owned entitlement sources; do not issue trials to existing users.
-- Apply only to an isolated database until a separate production approval.
-- Run the whole migration in one transaction. Serialize Auth signup across the legacy/trial cutoff.
LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE;
CREATE SCHEMA coachflow_private;
REVOKE ALL ON SCHEMA coachflow_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA coachflow_private TO authenticated;

CREATE TABLE public.trainer_entitlements (
  trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  policy_version text NOT NULL CHECK (policy_version IN ('legacy', 'trial14')),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  pro_source text CHECK (pro_source IN ('beta','manual','billing')),
  pro_valid_from timestamptz,
  pro_valid_until timestamptz,
  free_access_fixed_at timestamptz,
  CHECK ((trial_started_at IS NULL) = (trial_ends_at IS NULL)),
  CHECK (trial_ends_at IS NULL OR trial_ends_at > trial_started_at),
  CHECK ((pro_source IS NULL) = (pro_valid_from IS NULL)),
  CHECK (pro_valid_until IS NULL OR pro_valid_until > pro_valid_from)
);
CREATE TABLE public.trainer_client_access (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Retain an allocation tombstone when the client is archived/deleted.
  client_id uuid NOT NULL,
  slot smallint CHECK (slot BETWEEN 1 AND 3),
  allocated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  retired_at timestamptz,
  PRIMARY KEY (trainer_id, client_id),
  UNIQUE (trainer_id, slot),
  CHECK (retired_at IS NULL OR slot IS NULL)
);
CREATE TABLE public.trainer_personalization (
  trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  preferred_accent_theme text CHECK (preferred_accent_theme IN ('standard','olive','sand','dusty-rose')),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.trainer_trial_notices (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stage text NOT NULL CHECK (stage IN ('three_days','one_day','ended')),
  claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (trainer_id,stage)
);
CREATE TABLE public.workout_start_receipts (
  workout_id uuid PRIMARY KEY REFERENCES public.workouts(id) ON DELETE CASCADE,
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  trial_ends_at timestamptz,
  completion_deadline timestamptz,
  finished_at timestamptz,
  CHECK ((trial_ends_at IS NULL) = (completion_deadline IS NULL)),
  CHECK (trial_ends_at IS NULL OR started_at < trial_ends_at),
  CHECK (completion_deadline IS NULL OR completion_deadline = trial_ends_at + interval '3 hours')
);
CREATE INDEX workout_start_receipts_trainer_idx ON public.workout_start_receipts(trainer_id);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['trainer_entitlements','trainer_client_access','trainer_personalization','trainer_trial_notices','workout_start_receipts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
  END LOOP;
END $$;

-- Preserve old conditions. Beta grant moves out of the frontend allowlist.
INSERT INTO public.trainer_entitlements(trainer_id,policy_version,pro_source,pro_valid_from)
SELECT id,'legacy',
  CASE WHEN id='2e4e401d-e804-438e-ad89-40d616e3dda4'::uuid THEN 'beta' END,
  CASE WHEN id='2e4e401d-e804-438e-ad89-40d616e3dda4'::uuid THEN clock_timestamp() END
FROM auth.users;

CREATE FUNCTION coachflow_private.enroll_new_trainer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE started timestamptz := clock_timestamp();
BEGIN
  INSERT INTO public.trainer_entitlements(trainer_id,policy_version,trial_started_at,trial_ends_at)
  VALUES (NEW.id,'trial14',started,
    ((started AT TIME ZONE 'Europe/Moscow') + interval '14 days') AT TIME ZONE 'Europe/Moscow')
  ON CONFLICT (trainer_id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION coachflow_private.enroll_new_trainer() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER enroll_new_trainer_pro_trial AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION coachflow_private.enroll_new_trainer();

CREATE FUNCTION coachflow_private.has_pro(p_trainer uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT COALESCE((SELECT
    (e.pro_source IS NOT NULL AND e.pro_valid_from<=clock_timestamp()
      AND (e.pro_valid_until IS NULL OR clock_timestamp()<e.pro_valid_until))
    OR (e.trial_started_at<=clock_timestamp() AND clock_timestamp()<e.trial_ends_at)
    FROM public.trainer_entitlements e WHERE e.trainer_id=p_trainer),false);
$$;
REVOKE ALL ON FUNCTION coachflow_private.has_pro(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION coachflow_private.ensure_free_access(p_trainer uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e public.trainer_entitlements;
BEGIN
  SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=p_trainer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Entitlement is missing' USING ERRCODE='42501'; END IF;
  IF coachflow_private.has_pro(p_trainer) OR e.policy_version='legacy' OR e.free_access_fixed_at IS NOT NULL THEN RETURN; END IF;
  INSERT INTO public.trainer_client_access(trainer_id,client_id,slot)
  SELECT p_trainer,id,row_number() OVER (ORDER BY created_at,id)::smallint
  FROM (SELECT id,created_at FROM public.clients WHERE trainer_id=p_trainer AND is_active
        ORDER BY created_at,id LIMIT 3) first_clients;
  UPDATE public.trainer_entitlements SET free_access_fixed_at=clock_timestamp() WHERE trainer_id=p_trainer;
END $$;
REVOKE ALL ON FUNCTION coachflow_private.ensure_free_access(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.get_my_entitlement() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid(); e public.trainer_entitlements; pref text; pro boolean; n timestamptz;
BEGIN
  IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
  SELECT preferred_accent_theme INTO pref FROM public.trainer_personalization WHERE trainer_id=trainer;
  pro := coachflow_private.has_pro(trainer); n := clock_timestamp();
  RETURN jsonb_build_object('trainer_id',trainer,'plan',CASE WHEN pro THEN 'pro' ELSE 'free' END,
    'source',CASE WHEN pro AND e.pro_source IS NOT NULL AND e.pro_valid_from<=n
      AND (e.pro_valid_until IS NULL OR n<e.pro_valid_until) THEN e.pro_source
      WHEN pro THEN 'trial' ELSE NULL END,
    'trial_started_at',e.trial_started_at,'trial_ends_at',e.trial_ends_at,'server_now',n,
    'remaining_days',GREATEST(0,ceil(extract(epoch FROM (e.trial_ends_at-n))/86400))::int,
    'preferred_accent_theme',pref,'effective_accent_theme',CASE WHEN pro THEN COALESCE(pref,'standard') ELSE 'standard' END,
    'free_access_fixed_at',e.free_access_fixed_at);
END $$;

CREATE FUNCTION public.set_my_accent_theme(p_theme text, p_only_if_unset boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid();
BEGIN
  IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  IF p_theme NOT IN ('standard','olive','sand','dusty-rose') OR p_theme IS NULL THEN
    RAISE EXCEPTION 'Invalid theme' USING ERRCODE='23514';
  END IF;
  IF NOT coachflow_private.has_pro(trainer) THEN
    RAISE EXCEPTION 'Pro personalization is unavailable' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.trainer_personalization(trainer_id,preferred_accent_theme) VALUES(trainer,p_theme)
  ON CONFLICT (trainer_id) DO UPDATE SET preferred_accent_theme=EXCLUDED.preferred_accent_theme,updated_at=clock_timestamp()
  WHERE NOT p_only_if_unset OR trainer_personalization.preferred_accent_theme IS NULL;
  RETURN public.get_my_entitlement();
END $$;

CREATE FUNCTION public.claim_trial_notice() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid(); e public.trainer_entitlements; stage_due text; claimed text; days_to_end int;
BEGIN
  IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
  IF e.trial_ends_at IS NULL THEN RETURN NULL; END IF;
  IF e.pro_source IS NOT NULL AND e.pro_valid_from<=clock_timestamp()
    AND (e.pro_valid_until IS NULL OR e.pro_valid_until>clock_timestamp()) THEN RETURN NULL; END IF;
  days_to_end := (e.trial_ends_at AT TIME ZONE 'Europe/Moscow')::date
    - (clock_timestamp() AT TIME ZONE 'Europe/Moscow')::date;
  IF clock_timestamp()>=e.trial_ends_at THEN
    IF coachflow_private.has_pro(trainer) THEN RETURN NULL; END IF;
    stage_due := 'ended';
  ELSIF days_to_end<=1 THEN stage_due := 'one_day';
  ELSIF days_to_end<=3 THEN stage_due := 'three_days';
  ELSE RETURN NULL;
  END IF;
  INSERT INTO public.trainer_trial_notices(trainer_id,stage) VALUES(trainer,stage_due)
  ON CONFLICT DO NOTHING RETURNING stage INTO claimed;
  RETURN claimed;
END $$;
REVOKE ALL ON FUNCTION public.get_my_entitlement(),public.set_my_accent_theme(text,boolean),
  public.claim_trial_notice() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_entitlement(),public.set_my_accent_theme(text,boolean),
  public.claim_trial_notice() TO authenticated;

INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('20261010120000','pro_trial_entitlements',ARRAY[$cf_release_source_0$-- M36. Add server-owned entitlement sources; do not issue trials to existing users.
-- Apply only to an isolated database until a separate production approval.
-- Run the whole migration in one transaction. Serialize Auth signup across the legacy/trial cutoff.
LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE;
CREATE SCHEMA coachflow_private;
REVOKE ALL ON SCHEMA coachflow_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA coachflow_private TO authenticated;

CREATE TABLE public.trainer_entitlements (
  trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  policy_version text NOT NULL CHECK (policy_version IN ('legacy', 'trial14')),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  pro_source text CHECK (pro_source IN ('beta','manual','billing')),
  pro_valid_from timestamptz,
  pro_valid_until timestamptz,
  free_access_fixed_at timestamptz,
  CHECK ((trial_started_at IS NULL) = (trial_ends_at IS NULL)),
  CHECK (trial_ends_at IS NULL OR trial_ends_at > trial_started_at),
  CHECK ((pro_source IS NULL) = (pro_valid_from IS NULL)),
  CHECK (pro_valid_until IS NULL OR pro_valid_until > pro_valid_from)
);
CREATE TABLE public.trainer_client_access (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Retain an allocation tombstone when the client is archived/deleted.
  client_id uuid NOT NULL,
  slot smallint CHECK (slot BETWEEN 1 AND 3),
  allocated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  retired_at timestamptz,
  PRIMARY KEY (trainer_id, client_id),
  UNIQUE (trainer_id, slot),
  CHECK (retired_at IS NULL OR slot IS NULL)
);
CREATE TABLE public.trainer_personalization (
  trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  preferred_accent_theme text CHECK (preferred_accent_theme IN ('standard','olive','sand','dusty-rose')),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.trainer_trial_notices (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stage text NOT NULL CHECK (stage IN ('three_days','one_day','ended')),
  claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (trainer_id,stage)
);
CREATE TABLE public.workout_start_receipts (
  workout_id uuid PRIMARY KEY REFERENCES public.workouts(id) ON DELETE CASCADE,
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  trial_ends_at timestamptz,
  completion_deadline timestamptz,
  finished_at timestamptz,
  CHECK ((trial_ends_at IS NULL) = (completion_deadline IS NULL)),
  CHECK (trial_ends_at IS NULL OR started_at < trial_ends_at),
  CHECK (completion_deadline IS NULL OR completion_deadline = trial_ends_at + interval '3 hours')
);
CREATE INDEX workout_start_receipts_trainer_idx ON public.workout_start_receipts(trainer_id);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['trainer_entitlements','trainer_client_access','trainer_personalization','trainer_trial_notices','workout_start_receipts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
  END LOOP;
END $$;

-- Preserve old conditions. Beta grant moves out of the frontend allowlist.
INSERT INTO public.trainer_entitlements(trainer_id,policy_version,pro_source,pro_valid_from)
SELECT id,'legacy',
  CASE WHEN id='2e4e401d-e804-438e-ad89-40d616e3dda4'::uuid THEN 'beta' END,
  CASE WHEN id='2e4e401d-e804-438e-ad89-40d616e3dda4'::uuid THEN clock_timestamp() END
FROM auth.users;

CREATE FUNCTION coachflow_private.enroll_new_trainer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE started timestamptz := clock_timestamp();
BEGIN
  INSERT INTO public.trainer_entitlements(trainer_id,policy_version,trial_started_at,trial_ends_at)
  VALUES (NEW.id,'trial14',started,
    ((started AT TIME ZONE 'Europe/Moscow') + interval '14 days') AT TIME ZONE 'Europe/Moscow')
  ON CONFLICT (trainer_id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION coachflow_private.enroll_new_trainer() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER enroll_new_trainer_pro_trial AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION coachflow_private.enroll_new_trainer();

CREATE FUNCTION coachflow_private.has_pro(p_trainer uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT COALESCE((SELECT
    (e.pro_source IS NOT NULL AND e.pro_valid_from<=clock_timestamp()
      AND (e.pro_valid_until IS NULL OR clock_timestamp()<e.pro_valid_until))
    OR (e.trial_started_at<=clock_timestamp() AND clock_timestamp()<e.trial_ends_at)
    FROM public.trainer_entitlements e WHERE e.trainer_id=p_trainer),false);
$$;
REVOKE ALL ON FUNCTION coachflow_private.has_pro(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION coachflow_private.ensure_free_access(p_trainer uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e public.trainer_entitlements;
BEGIN
  SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=p_trainer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Entitlement is missing' USING ERRCODE='42501'; END IF;
  IF coachflow_private.has_pro(p_trainer) OR e.policy_version='legacy' OR e.free_access_fixed_at IS NOT NULL THEN RETURN; END IF;
  INSERT INTO public.trainer_client_access(trainer_id,client_id,slot)
  SELECT p_trainer,id,row_number() OVER (ORDER BY created_at,id)::smallint
  FROM (SELECT id,created_at FROM public.clients WHERE trainer_id=p_trainer AND is_active
        ORDER BY created_at,id LIMIT 3) first_clients;
  UPDATE public.trainer_entitlements SET free_access_fixed_at=clock_timestamp() WHERE trainer_id=p_trainer;
END $$;
REVOKE ALL ON FUNCTION coachflow_private.ensure_free_access(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.get_my_entitlement() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid(); e public.trainer_entitlements; pref text; pro boolean; n timestamptz;
BEGIN
  IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
  SELECT preferred_accent_theme INTO pref FROM public.trainer_personalization WHERE trainer_id=trainer;
  pro := coachflow_private.has_pro(trainer); n := clock_timestamp();
  RETURN jsonb_build_object('trainer_id',trainer,'plan',CASE WHEN pro THEN 'pro' ELSE 'free' END,
    'source',CASE WHEN pro AND e.pro_source IS NOT NULL AND e.pro_valid_from<=n
      AND (e.pro_valid_until IS NULL OR n<e.pro_valid_until) THEN e.pro_source
      WHEN pro THEN 'trial' ELSE NULL END,
    'trial_started_at',e.trial_started_at,'trial_ends_at',e.trial_ends_at,'server_now',n,
    'remaining_days',GREATEST(0,ceil(extract(epoch FROM (e.trial_ends_at-n))/86400))::int,
    'preferred_accent_theme',pref,'effective_accent_theme',CASE WHEN pro THEN COALESCE(pref,'standard') ELSE 'standard' END,
    'free_access_fixed_at',e.free_access_fixed_at);
END $$;

CREATE FUNCTION public.set_my_accent_theme(p_theme text, p_only_if_unset boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid();
BEGIN
  IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  IF p_theme NOT IN ('standard','olive','sand','dusty-rose') OR p_theme IS NULL THEN
    RAISE EXCEPTION 'Invalid theme' USING ERRCODE='23514';
  END IF;
  IF NOT coachflow_private.has_pro(trainer) THEN
    RAISE EXCEPTION 'Pro personalization is unavailable' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.trainer_personalization(trainer_id,preferred_accent_theme) VALUES(trainer,p_theme)
  ON CONFLICT (trainer_id) DO UPDATE SET preferred_accent_theme=EXCLUDED.preferred_accent_theme,updated_at=clock_timestamp()
  WHERE NOT p_only_if_unset OR trainer_personalization.preferred_accent_theme IS NULL;
  RETURN public.get_my_entitlement();
END $$;

CREATE FUNCTION public.claim_trial_notice() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid(); e public.trainer_entitlements; stage_due text; claimed text; days_to_end int;
BEGIN
  IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
  IF e.trial_ends_at IS NULL THEN RETURN NULL; END IF;
  IF e.pro_source IS NOT NULL AND e.pro_valid_from<=clock_timestamp()
    AND (e.pro_valid_until IS NULL OR e.pro_valid_until>clock_timestamp()) THEN RETURN NULL; END IF;
  days_to_end := (e.trial_ends_at AT TIME ZONE 'Europe/Moscow')::date
    - (clock_timestamp() AT TIME ZONE 'Europe/Moscow')::date;
  IF clock_timestamp()>=e.trial_ends_at THEN
    IF coachflow_private.has_pro(trainer) THEN RETURN NULL; END IF;
    stage_due := 'ended';
  ELSIF days_to_end<=1 THEN stage_due := 'one_day';
  ELSIF days_to_end<=3 THEN stage_due := 'three_days';
  ELSE RETURN NULL;
  END IF;
  INSERT INTO public.trainer_trial_notices(trainer_id,stage) VALUES(trainer,stage_due)
  ON CONFLICT DO NOTHING RETURNING stage INTO claimed;
  RETURN claimed;
END $$;
REVOKE ALL ON FUNCTION public.get_my_entitlement(),public.set_my_accent_theme(text,boolean),
  public.claim_trial_notice() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_entitlement(),public.set_my_accent_theme(text,boolean),
  public.claim_trial_notice() TO authenticated;
$cf_release_source_0$]);

-- Exact canonical migration: 20261010130000_enforce_pro_trial_access.sql

-- An explicit account deletion must still remove the trainer's own data,
-- including locked history. This transaction-bound capability is not client-writable.
CREATE TABLE coachflow_private.account_deletion_requests(trainer_id uuid PRIMARY KEY, transaction_id xid8 NOT NULL);
REVOKE ALL ON coachflow_private.account_deletion_requests FROM PUBLIC,anon,authenticated;
CREATE FUNCTION coachflow_private.deleting_own_account() RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM coachflow_private.account_deletion_requests
   WHERE trainer_id=auth.uid() AND transaction_id=pg_current_xact_id());
$$;
REVOKE ALL ON FUNCTION coachflow_private.deleting_own_account() FROM PUBLIC,anon,authenticated;
ALTER FUNCTION public.delete_trainer_account() RENAME TO delete_trainer_account_m37_base;
REVOKE ALL ON FUNCTION public.delete_trainer_account_m37_base() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.delete_trainer_account() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE='42501'; END IF;
 INSERT INTO coachflow_private.account_deletion_requests VALUES(trainer,pg_current_xact_id());
 PERFORM public.delete_trainer_account_m37_base();
 DELETE FROM coachflow_private.account_deletion_requests WHERE trainer_id=trainer;
END $$;
REVOKE ALL ON FUNCTION public.delete_trainer_account() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.delete_trainer_account() TO authenticated;

-- M37. Apply entitlement checks in addition to the historical ownership policies.
-- M32/M33 functions remain intact behind guarded wrappers.
CREATE FUNCTION coachflow_private.can_client(p_client uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.clients c JOIN public.trainer_entitlements e ON e.trainer_id=c.trainer_id
    WHERE c.id=p_client AND c.trainer_id=auth.uid() AND c.is_active AND
      (coachflow_private.has_pro(c.trainer_id) OR e.policy_version='legacy'
       OR EXISTS(SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=c.trainer_id
         AND a.client_id=c.id AND a.slot IS NOT NULL AND a.retired_at IS NULL)));
$$;
CREATE FUNCTION coachflow_private.can_workout(p_workout uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=auth.uid()
    AND (coachflow_private.can_client(w.client_id)
      OR EXISTS(SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=w.id
        AND r.trainer_id=w.trainer_id AND r.client_id=w.client_id AND r.started_at<r.trial_ends_at
        AND clock_timestamp()<r.completion_deadline)));
$$;
CREATE FUNCTION coachflow_private.can_exercise(p_exercise uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workout_exercises x WHERE x.id=p_exercise AND coachflow_private.can_workout(x.workout_id));
$$;
CREATE FUNCTION coachflow_private.can_template(p_template uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workout_templates t WHERE t.id=p_template AND
    ((t.trainer_id IS NULL AND t.is_global) OR
      (t.trainer_id=auth.uid() AND (t.client_id IS NULL OR coachflow_private.can_client(t.client_id)))));
$$;
CREATE FUNCTION coachflow_private.my_pro() RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT auth.uid() IS NOT NULL AND coachflow_private.has_pro(auth.uid());
$$;
REVOKE ALL ON FUNCTION coachflow_private.can_client(uuid),coachflow_private.can_workout(uuid),
 coachflow_private.can_exercise(uuid),coachflow_private.can_template(uuid),coachflow_private.my_pro() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.can_client(uuid),coachflow_private.can_workout(uuid),
 coachflow_private.can_exercise(uuid),coachflow_private.can_template(uuid),coachflow_private.my_pro() TO authenticated;

-- M37 integration fix: SELECT/RETURNING checks run before the new tuple is query-visible.
-- Verify the row fields rather than looking up the same row by ID.
CREATE FUNCTION coachflow_private.can_client_row(p_trainer uuid,p_client uuid,p_active boolean)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_trainer=auth.uid() AND p_active AND EXISTS(
  SELECT 1 FROM public.trainer_entitlements e WHERE e.trainer_id=p_trainer
  AND (coachflow_private.has_pro(p_trainer) OR e.policy_version='legacy' OR EXISTS(
   SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=p_trainer AND a.client_id=p_client
   AND a.slot IS NOT NULL AND a.retired_at IS NULL)));
$$;
CREATE FUNCTION coachflow_private.can_workout_row(p_trainer uuid,p_workout uuid,p_client uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_trainer=auth.uid() AND (coachflow_private.can_client(p_client) OR EXISTS(
  SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=p_workout AND r.trainer_id=p_trainer
   AND r.client_id=p_client AND r.started_at<r.trial_ends_at AND clock_timestamp()<r.completion_deadline));
$$;
REVOKE ALL ON FUNCTION coachflow_private.can_client_row(uuid,uuid,boolean),coachflow_private.can_workout_row(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.can_client_row(uuid,uuid,boolean),coachflow_private.can_workout_row(uuid,uuid,uuid) TO authenticated;

CREATE POLICY "Entitlement client reads" ON public.clients AS RESTRICTIVE FOR SELECT TO authenticated
 USING (coachflow_private.can_client_row(trainer_id,id,is_active));
CREATE POLICY "Entitlement client updates" ON public.clients AS RESTRICTIVE FOR UPDATE TO authenticated
 USING (coachflow_private.can_client(id)) WITH CHECK (trainer_id=auth.uid());
CREATE POLICY "Entitlement client deletes" ON public.clients AS RESTRICTIVE FOR DELETE TO authenticated USING(false);
-- Hard deletion of a client is never the downgrade/slot-release operation.
REVOKE DELETE ON public.clients FROM authenticated;
-- Raw stored Pro colors must not be readable through the public table.
REVOKE SELECT ON public.clients FROM authenticated;
DO $$
DECLARE cols text;
BEGIN
 SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) INTO cols FROM pg_attribute
 WHERE attrelid='public.clients'::regclass AND attnum>0 AND NOT attisdropped AND attname<>'color_label';
 EXECUTE 'GRANT SELECT (' || cols || ') ON public.clients TO authenticated';
END $$;

CREATE POLICY "Entitlement workout reads" ON public.workouts AS RESTRICTIVE FOR SELECT TO authenticated
 USING(coachflow_private.can_workout_row(trainer_id,id,client_id));
CREATE POLICY "Entitlement workout inserts" ON public.workouts AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK(coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement workout updates" ON public.workouts AS RESTRICTIVE FOR UPDATE TO authenticated
 USING(coachflow_private.can_workout(id)) WITH CHECK(trainer_id=auth.uid());
CREATE POLICY "Entitlement workout deletes" ON public.workouts AS RESTRICTIVE FOR DELETE TO authenticated
 USING(coachflow_private.can_client(client_id));

CREATE POLICY "Entitlement workout exercises" ON public.workout_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement workout sets" ON public.workout_exercise_sets AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_exercise(workout_exercise_id)) WITH CHECK(coachflow_private.can_exercise(workout_exercise_id));
CREATE POLICY "Entitlement workout groups" ON public.workout_exercise_groups AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement workout slots" ON public.workout_exercise_group_slots AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement measurements" ON public.client_measurements AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_client(client_id)) WITH CHECK(coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement templates" ON public.workout_templates AS RESTRICTIVE FOR ALL TO authenticated
 USING(client_id IS NULL OR coachflow_private.can_client(client_id))
 WITH CHECK(client_id IS NULL OR coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement template exercises" ON public.workout_template_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_template(template_id)) WITH CHECK(coachflow_private.can_template(template_id));
CREATE POLICY "Entitlement template groups" ON public.workout_template_exercise_groups AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_template(template_id)) WITH CHECK(coachflow_private.can_template(template_id));
CREATE POLICY "Entitlement favorites" ON public.trainer_favorite_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.my_pro()) WITH CHECK(coachflow_private.my_pro());

CREATE FUNCTION coachflow_private.guard_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid(); free_slot smallint; e public.trainer_entitlements;
BEGIN
  IF coachflow_private.deleting_own_account() THEN RETURN NEW; END IF;
  IF trainer IS NULL THEN RETURN NEW; END IF; -- trusted maintenance; browser still subject to ownership RLS
  IF NEW.trainer_id<>trainer OR (TG_OP='UPDATE' AND OLD.trainer_id<>trainer) THEN
    RAISE EXCEPTION 'Client ownership mismatch' USING ERRCODE='42501';
  END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
  IF TG_OP='UPDATE' AND (NEW.id<>OLD.id OR NEW.created_at<>OLD.created_at) THEN
    RAISE EXCEPTION 'Client identity/order is immutable' USING ERRCODE='42501';
  END IF;
  IF NOT coachflow_private.has_pro(trainer) AND
    ((TG_OP='INSERT' AND NEW.color_label IS NOT NULL) OR
     (TG_OP='UPDATE' AND NEW.color_label IS DISTINCT FROM OLD.color_label)) THEN
    RAISE EXCEPTION 'Pro color labels are unavailable' USING ERRCODE='42501';
  END IF;
  IF TG_OP='INSERT' THEN
    NEW.created_at:=clock_timestamp();
    IF NOT coachflow_private.has_pro(trainer) AND NEW.is_active THEN
      IF e.policy_version='legacy' THEN
        IF (SELECT count(*) FROM public.clients WHERE trainer_id=trainer AND is_active)>=3 THEN
          RAISE EXCEPTION 'Free client limit reached' USING ERRCODE='42501';
        END IF;
      ELSE
        SELECT s::smallint INTO free_slot FROM generate_series(1,3) s WHERE NOT EXISTS(
          SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=trainer AND a.slot=s) ORDER BY s LIMIT 1;
        IF free_slot IS NULL THEN RAISE EXCEPTION 'Free client limit reached' USING ERRCODE='42501'; END IF;
        INSERT INTO public.trainer_client_access(trainer_id,client_id,slot) VALUES(trainer,NEW.id,free_slot);
      END IF;
    END IF;
  ELSIF NOT coachflow_private.has_pro(trainer) THEN
    IF OLD.is_active=false AND NEW.is_active=true THEN
      RAISE EXCEPTION 'Only new clients may fill a released Free slot' USING ERRCODE='42501';
    END IF;
    IF OLD.is_active AND NOT coachflow_private.can_client(OLD.id) THEN
      RAISE EXCEPTION 'Client is locked' USING ERRCODE='42501';
    END IF;

  END IF;
  IF TG_OP='UPDATE' AND OLD.is_active AND NOT NEW.is_active THEN
    UPDATE public.trainer_client_access SET slot=NULL,retired_at=clock_timestamp() WHERE trainer_id=trainer AND client_id=OLD.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_entitlement_client_guard BEFORE INSERT OR UPDATE ON public.clients
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_client();

CREATE FUNCTION coachflow_private.assert_workout_write(p_workout uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE w public.workouts;
BEGIN
  PERFORM coachflow_private.ensure_free_access(auth.uid());
  SELECT * INTO w FROM public.workouts WHERE id=p_workout AND trainer_id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout was not found or is unavailable' USING ERRCODE='P0001'; END IF;
  IF NOT coachflow_private.can_workout(p_workout) THEN
    RAISE EXCEPTION 'Workout access expired or unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT coachflow_private.can_client(w.client_id) AND
    (w.status='completed' OR EXISTS(SELECT 1 FROM public.workout_start_receipts WHERE workout_id=w.id AND finished_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Grace workout is already completed' USING ERRCODE='42501';
  END IF;
END $$;
CREATE FUNCTION coachflow_private.guard_workout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
  IF coachflow_private.deleting_own_account() THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
  IF trainer IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  IF TG_OP='INSERT' THEN
    IF NEW.trainer_id<>trainer OR NOT coachflow_private.can_client(NEW.client_id) THEN
      RAISE EXCEPTION 'Workout client is unavailable' USING ERRCODE='42501';
    END IF;
  ELSE
    PERFORM coachflow_private.assert_workout_write(OLD.id);
    IF TG_OP='DELETE' THEN
      IF NOT coachflow_private.can_client(OLD.client_id) THEN RAISE EXCEPTION 'Grace cannot delete workouts' USING ERRCODE='42501'; END IF;
      RETURN OLD;
    END IF;
    IF NEW.id<>OLD.id OR NEW.trainer_id<>OLD.trainer_id OR NEW.created_at<>OLD.created_at THEN
      RAISE EXCEPTION 'Workout identity is immutable' USING ERRCODE='42501';
    END IF;
    IF NOT coachflow_private.can_client(OLD.client_id) THEN
      IF NEW.client_id<>OLD.client_id OR NEW.template_id IS DISTINCT FROM OLD.template_id
        OR NEW.scheduled_date IS DISTINCT FROM OLD.scheduled_date OR NEW.scheduled_time IS DISTINCT FROM OLD.scheduled_time THEN
        RAISE EXCEPTION 'Grace only permits saving this workout' USING ERRCODE='42501';
      END IF;
    ELSIF NOT coachflow_private.can_client(NEW.client_id) THEN
      RAISE EXCEPTION 'Target client is locked' USING ERRCODE='42501';
    END IF;
    IF NEW.client_id<>OLD.client_id THEN DELETE FROM public.workout_start_receipts WHERE workout_id=OLD.id; END IF;
    IF NEW.status='completed' AND OLD.status<>'completed' THEN
      NEW.completed_at:=clock_timestamp();
      UPDATE public.workout_start_receipts SET finished_at=clock_timestamp() WHERE workout_id=OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_entitlement_workout_guard BEFORE INSERT OR UPDATE OR DELETE ON public.workouts
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_workout();

CREATE FUNCTION coachflow_private.guard_workout_child() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE previous_id uuid; next_id uuid;
BEGIN
 IF coachflow_private.deleting_own_account() THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF auth.uid() IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_TABLE_NAME='workout_exercise_sets' THEN
   IF TG_OP<>'INSERT' THEN SELECT workout_id INTO previous_id FROM public.workout_exercises WHERE id=OLD.workout_exercise_id; END IF;
   IF TG_OP<>'DELETE' THEN SELECT workout_id INTO next_id FROM public.workout_exercises WHERE id=NEW.workout_exercise_id; END IF;
 ELSE
   IF TG_OP<>'INSERT' THEN previous_id:=OLD.workout_id; END IF;
   IF TG_OP<>'DELETE' THEN next_id:=NEW.workout_id; END IF;
 END IF;
 IF TG_OP='DELETE' AND pg_trigger_depth()>1 AND (previous_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=previous_id)) THEN RETURN OLD; END IF;
 IF previous_id IS NOT NULL THEN PERFORM coachflow_private.assert_workout_write(previous_id); END IF;
 IF next_id IS NOT NULL THEN PERFORM coachflow_private.assert_workout_write(next_id); END IF;
 IF TG_OP='UPDATE' AND previous_id IS DISTINCT FROM next_id AND NOT (
   EXISTS(SELECT 1 FROM public.workouts WHERE id=previous_id AND coachflow_private.can_client(client_id))
   AND EXISTS(SELECT 1 FROM public.workouts WHERE id=next_id AND coachflow_private.can_client(client_id))) THEN
   RAISE EXCEPTION 'Workout child identity is immutable' USING ERRCODE='42501';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['workout_exercises','workout_exercise_sets','workout_exercise_groups','workout_exercise_group_slots'] LOOP
   EXECUTE format('CREATE TRIGGER aa_entitlement_child_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_workout_child()',t);
 END LOOP;
END $$;

CREATE FUNCTION public.list_my_clients() RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(trainer);
 RETURN QUERY SELECT
   CASE WHEN coachflow_private.can_client(c.id) THEN
     (to_jsonb(c) || jsonb_build_object('color_label',CASE WHEN coachflow_private.has_pro(trainer) THEN c.color_label ELSE NULL END,'access_locked',false))
   ELSE jsonb_build_object('id',c.id,'trainer_id',trainer,'first_name',c.first_name,'last_name',c.last_name,
     'is_active',c.is_active,'created_at',c.created_at,'access_locked',true,'color_label',NULL,
     'goal','','notes','','limitations','','weight',NULL,'measurement_notes','','photo_url',NULL)
   END
 FROM public.clients c WHERE c.trainer_id=trainer AND c.is_active ORDER BY c.created_at,c.id;
END $$;
CREATE FUNCTION public.get_my_client(p_client_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF NOT coachflow_private.can_client(p_client_id) THEN RETURN NULL; END IF;
 SELECT to_jsonb(c) || jsonb_build_object('color_label',CASE WHEN coachflow_private.my_pro() THEN c.color_label ELSE NULL END,'access_locked',false)
 INTO result FROM public.clients c WHERE c.id=p_client_id AND c.trainer_id=auth.uid();
 RETURN result;
END $$;
CREATE FUNCTION public.begin_workouts(p_workout_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid(); wid uuid; w public.workouts; receipt public.workout_start_receipts; e public.trainer_entitlements; n timestamptz;
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 IF p_workout_ids IS NULL OR cardinality(p_workout_ids) NOT BETWEEN 1 AND 32 OR array_position(p_workout_ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Invalid workout list' USING ERRCODE='23514'; END IF;
 PERFORM coachflow_private.ensure_free_access(trainer);
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
 FOR wid IN SELECT DISTINCT unnest(p_workout_ids) ORDER BY 1 LOOP
   SELECT * INTO w FROM public.workouts WHERE id=wid AND trainer_id=trainer FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Workout not found' USING ERRCODE='42501'; END IF;
   IF w.status='completed' THEN
     IF NOT coachflow_private.can_workout(wid) THEN RAISE EXCEPTION 'Workout unavailable' USING ERRCODE='42501'; END IF;
     CONTINUE;
   END IF;
   SELECT * INTO receipt FROM public.workout_start_receipts WHERE workout_id=wid;
   IF FOUND THEN
     IF NOT coachflow_private.can_workout(wid) THEN RAISE EXCEPTION 'Workout completion window expired' USING ERRCODE='42501'; END IF;
     CONTINUE;
   END IF;
   IF NOT coachflow_private.can_client(w.client_id) THEN RAISE EXCEPTION 'Cannot start workout for locked client' USING ERRCODE='42501'; END IF;
   n:=clock_timestamp();
   INSERT INTO public.workout_start_receipts(workout_id,trainer_id,client_id,started_at,trial_ends_at,completion_deadline)
   VALUES(wid,trainer,w.client_id,n,
     CASE WHEN n<e.trial_ends_at THEN e.trial_ends_at END,
     CASE WHEN n<e.trial_ends_at THEN e.trial_ends_at+interval '3 hours' END);
 END LOOP;
 RETURN jsonb_build_object('server_now',clock_timestamp(),'trial_ends_at',e.trial_ends_at,
   'completion_deadlines',(SELECT jsonb_object_agg(workout_id::text,completion_deadline)
    FROM public.workout_start_receipts WHERE trainer_id=trainer AND workout_id=ANY(p_workout_ids)));
END $$;

-- Preserve all historical atomic implementations and default parameters.
ALTER FUNCTION public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz)
 RENAME TO save_workout_plan_atomic_m37_base;
ALTER FUNCTION public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)
 RENAME TO reschedule_workout_atomic_m37_base;
ALTER FUNCTION public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])
 RENAME TO replace_remaining_workout_sets_atomic_m37_base;
CREATE FUNCTION public.save_workout_plan_atomic(
 p_workout_id uuid,p_template_id uuid,p_client_id uuid,p_name text,p_scheduled_date date,
 p_scheduled_time time without time zone,p_entries jsonb,p_expected_updated_at timestamptz DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF p_workout_id IS NULL THEN
   IF NOT coachflow_private.can_client(p_client_id) THEN RAISE EXCEPTION 'Workout client is unavailable' USING ERRCODE='23514'; END IF;
 ELSE PERFORM coachflow_private.assert_workout_write(p_workout_id); END IF;
 IF p_template_id IS NOT NULL AND NOT coachflow_private.can_template(p_template_id) AND NOT (
   p_workout_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND trainer_id=auth.uid()
    AND template_id=p_template_id AND client_id=p_client_id AND coachflow_private.can_workout(id))) THEN
   RAISE EXCEPTION 'Workout template is unavailable' USING ERRCODE='23514';
 END IF;
 RETURN public.save_workout_plan_atomic_m37_base(p_workout_id,p_template_id,p_client_id,p_name,p_scheduled_date,p_scheduled_time,p_entries,p_expected_updated_at);
END $$;
CREATE FUNCTION public.reschedule_workout_atomic(
 p_workout_id uuid,p_scheduled_date date,p_scheduled_time time without time zone,
 p_update_time boolean DEFAULT true,p_name text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.assert_workout_write(p_workout_id);
 IF NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND coachflow_private.can_client(client_id)) THEN
   RAISE EXCEPTION 'Grace cannot reschedule workouts' USING ERRCODE='42501';
 END IF;
 RETURN public.reschedule_workout_atomic_m37_base(p_workout_id,p_scheduled_date,p_scheduled_time,p_update_time,p_name);
END $$;
CREATE FUNCTION public.replace_remaining_workout_sets_atomic(
 p_workout_exercise_id uuid,p_replacement_exercise_id uuid,p_ordered_workout_exercise_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE wid uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT x.workout_id INTO wid FROM public.workout_exercises x JOIN public.workouts w ON w.id=x.workout_id
  WHERE x.id=p_workout_exercise_id AND w.trainer_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise was not found or is unavailable' USING ERRCODE='P0001'; END IF;
 PERFORM coachflow_private.assert_workout_write(wid);
 RETURN public.replace_remaining_workout_sets_atomic_m37_base(p_workout_exercise_id,p_replacement_exercise_id,p_ordered_workout_exercise_ids);
END $$;
REVOKE ALL ON FUNCTION public.save_workout_plan_atomic_m37_base(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic_m37_base(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic_m37_base(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION coachflow_private.guard_client(),coachflow_private.guard_workout(),
 coachflow_private.guard_workout_child(),coachflow_private.assert_workout_write(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.list_my_clients(),public.get_my_client(uuid),public.begin_workouts(uuid[]),
 public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_clients(),public.get_my_client(uuid),public.begin_workouts(uuid[]),
 public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[]) TO authenticated;

CREATE FUNCTION public.archive_my_client(p_client_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF NOT coachflow_private.can_client(p_client_id) THEN RAISE EXCEPTION 'Client locked' USING ERRCODE='42501'; END IF;
 UPDATE public.clients SET is_active=false WHERE id=p_client_id AND trainer_id=auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.archive_my_client(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.archive_my_client(uuid) TO authenticated;

-- The old UPDATE policy resolves client ownership through visible client rows.
-- A workout-scoped grace receipt must not expose that client's profile.
-- Keep its canonical reference checks in a narrow definer helper instead.
CREATE FUNCTION coachflow_private.valid_workout_targets(p_workout uuid,p_client uuid,p_template uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.clients WHERE id=p_client AND trainer_id=auth.uid())
 AND (p_template IS NULL OR EXISTS(
   SELECT 1 FROM public.workout_templates t WHERE t.id=p_template
   AND ((t.trainer_id=auth.uid() AND NOT t.is_global AND lower(btrim(t.category))<>'global')
     OR (t.trainer_id IS NULL AND t.is_global))
   AND (coachflow_private.can_template(t.id) OR EXISTS(
     SELECT 1 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=auth.uid()
       AND w.client_id=p_client AND w.template_id=p_template AND coachflow_private.can_workout(w.id)
       AND NOT coachflow_private.can_client(w.client_id)))
 ));
$$;
REVOKE ALL ON FUNCTION coachflow_private.valid_workout_targets(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.valid_workout_targets(uuid,uuid,uuid) TO authenticated;
DROP POLICY "Trainers update own workouts" ON public.workouts;
CREATE POLICY "Trainers update own workouts" ON public.workouts FOR UPDATE TO authenticated
 USING(trainer_id=(SELECT auth.uid()))
 WITH CHECK(trainer_id=(SELECT auth.uid()) AND coachflow_private.valid_workout_targets(id,client_id,template_id));


INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('20261010130000','enforce_pro_trial_access',ARRAY[$cf_release_source_1$
-- An explicit account deletion must still remove the trainer's own data,
-- including locked history. This transaction-bound capability is not client-writable.
CREATE TABLE coachflow_private.account_deletion_requests(trainer_id uuid PRIMARY KEY, transaction_id xid8 NOT NULL);
REVOKE ALL ON coachflow_private.account_deletion_requests FROM PUBLIC,anon,authenticated;
CREATE FUNCTION coachflow_private.deleting_own_account() RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM coachflow_private.account_deletion_requests
   WHERE trainer_id=auth.uid() AND transaction_id=pg_current_xact_id());
$$;
REVOKE ALL ON FUNCTION coachflow_private.deleting_own_account() FROM PUBLIC,anon,authenticated;
ALTER FUNCTION public.delete_trainer_account() RENAME TO delete_trainer_account_m37_base;
REVOKE ALL ON FUNCTION public.delete_trainer_account_m37_base() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.delete_trainer_account() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE='42501'; END IF;
 INSERT INTO coachflow_private.account_deletion_requests VALUES(trainer,pg_current_xact_id());
 PERFORM public.delete_trainer_account_m37_base();
 DELETE FROM coachflow_private.account_deletion_requests WHERE trainer_id=trainer;
END $$;
REVOKE ALL ON FUNCTION public.delete_trainer_account() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.delete_trainer_account() TO authenticated;

-- M37. Apply entitlement checks in addition to the historical ownership policies.
-- M32/M33 functions remain intact behind guarded wrappers.
CREATE FUNCTION coachflow_private.can_client(p_client uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.clients c JOIN public.trainer_entitlements e ON e.trainer_id=c.trainer_id
    WHERE c.id=p_client AND c.trainer_id=auth.uid() AND c.is_active AND
      (coachflow_private.has_pro(c.trainer_id) OR e.policy_version='legacy'
       OR EXISTS(SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=c.trainer_id
         AND a.client_id=c.id AND a.slot IS NOT NULL AND a.retired_at IS NULL)));
$$;
CREATE FUNCTION coachflow_private.can_workout(p_workout uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=auth.uid()
    AND (coachflow_private.can_client(w.client_id)
      OR EXISTS(SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=w.id
        AND r.trainer_id=w.trainer_id AND r.client_id=w.client_id AND r.started_at<r.trial_ends_at
        AND clock_timestamp()<r.completion_deadline)));
$$;
CREATE FUNCTION coachflow_private.can_exercise(p_exercise uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workout_exercises x WHERE x.id=p_exercise AND coachflow_private.can_workout(x.workout_id));
$$;
CREATE FUNCTION coachflow_private.can_template(p_template uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workout_templates t WHERE t.id=p_template AND
    ((t.trainer_id IS NULL AND t.is_global) OR
      (t.trainer_id=auth.uid() AND (t.client_id IS NULL OR coachflow_private.can_client(t.client_id)))));
$$;
CREATE FUNCTION coachflow_private.my_pro() RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT auth.uid() IS NOT NULL AND coachflow_private.has_pro(auth.uid());
$$;
REVOKE ALL ON FUNCTION coachflow_private.can_client(uuid),coachflow_private.can_workout(uuid),
 coachflow_private.can_exercise(uuid),coachflow_private.can_template(uuid),coachflow_private.my_pro() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.can_client(uuid),coachflow_private.can_workout(uuid),
 coachflow_private.can_exercise(uuid),coachflow_private.can_template(uuid),coachflow_private.my_pro() TO authenticated;

-- M37 integration fix: SELECT/RETURNING checks run before the new tuple is query-visible.
-- Verify the row fields rather than looking up the same row by ID.
CREATE FUNCTION coachflow_private.can_client_row(p_trainer uuid,p_client uuid,p_active boolean)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_trainer=auth.uid() AND p_active AND EXISTS(
  SELECT 1 FROM public.trainer_entitlements e WHERE e.trainer_id=p_trainer
  AND (coachflow_private.has_pro(p_trainer) OR e.policy_version='legacy' OR EXISTS(
   SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=p_trainer AND a.client_id=p_client
   AND a.slot IS NOT NULL AND a.retired_at IS NULL)));
$$;
CREATE FUNCTION coachflow_private.can_workout_row(p_trainer uuid,p_workout uuid,p_client uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_trainer=auth.uid() AND (coachflow_private.can_client(p_client) OR EXISTS(
  SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=p_workout AND r.trainer_id=p_trainer
   AND r.client_id=p_client AND r.started_at<r.trial_ends_at AND clock_timestamp()<r.completion_deadline));
$$;
REVOKE ALL ON FUNCTION coachflow_private.can_client_row(uuid,uuid,boolean),coachflow_private.can_workout_row(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.can_client_row(uuid,uuid,boolean),coachflow_private.can_workout_row(uuid,uuid,uuid) TO authenticated;

CREATE POLICY "Entitlement client reads" ON public.clients AS RESTRICTIVE FOR SELECT TO authenticated
 USING (coachflow_private.can_client_row(trainer_id,id,is_active));
CREATE POLICY "Entitlement client updates" ON public.clients AS RESTRICTIVE FOR UPDATE TO authenticated
 USING (coachflow_private.can_client(id)) WITH CHECK (trainer_id=auth.uid());
CREATE POLICY "Entitlement client deletes" ON public.clients AS RESTRICTIVE FOR DELETE TO authenticated USING(false);
-- Hard deletion of a client is never the downgrade/slot-release operation.
REVOKE DELETE ON public.clients FROM authenticated;
-- Raw stored Pro colors must not be readable through the public table.
REVOKE SELECT ON public.clients FROM authenticated;
DO $$
DECLARE cols text;
BEGIN
 SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) INTO cols FROM pg_attribute
 WHERE attrelid='public.clients'::regclass AND attnum>0 AND NOT attisdropped AND attname<>'color_label';
 EXECUTE 'GRANT SELECT (' || cols || ') ON public.clients TO authenticated';
END $$;

CREATE POLICY "Entitlement workout reads" ON public.workouts AS RESTRICTIVE FOR SELECT TO authenticated
 USING(coachflow_private.can_workout_row(trainer_id,id,client_id));
CREATE POLICY "Entitlement workout inserts" ON public.workouts AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK(coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement workout updates" ON public.workouts AS RESTRICTIVE FOR UPDATE TO authenticated
 USING(coachflow_private.can_workout(id)) WITH CHECK(trainer_id=auth.uid());
CREATE POLICY "Entitlement workout deletes" ON public.workouts AS RESTRICTIVE FOR DELETE TO authenticated
 USING(coachflow_private.can_client(client_id));

CREATE POLICY "Entitlement workout exercises" ON public.workout_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement workout sets" ON public.workout_exercise_sets AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_exercise(workout_exercise_id)) WITH CHECK(coachflow_private.can_exercise(workout_exercise_id));
CREATE POLICY "Entitlement workout groups" ON public.workout_exercise_groups AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement workout slots" ON public.workout_exercise_group_slots AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement measurements" ON public.client_measurements AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_client(client_id)) WITH CHECK(coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement templates" ON public.workout_templates AS RESTRICTIVE FOR ALL TO authenticated
 USING(client_id IS NULL OR coachflow_private.can_client(client_id))
 WITH CHECK(client_id IS NULL OR coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement template exercises" ON public.workout_template_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_template(template_id)) WITH CHECK(coachflow_private.can_template(template_id));
CREATE POLICY "Entitlement template groups" ON public.workout_template_exercise_groups AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_template(template_id)) WITH CHECK(coachflow_private.can_template(template_id));
CREATE POLICY "Entitlement favorites" ON public.trainer_favorite_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.my_pro()) WITH CHECK(coachflow_private.my_pro());

CREATE FUNCTION coachflow_private.guard_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid(); free_slot smallint; e public.trainer_entitlements;
BEGIN
  IF coachflow_private.deleting_own_account() THEN RETURN NEW; END IF;
  IF trainer IS NULL THEN RETURN NEW; END IF; -- trusted maintenance; browser still subject to ownership RLS
  IF NEW.trainer_id<>trainer OR (TG_OP='UPDATE' AND OLD.trainer_id<>trainer) THEN
    RAISE EXCEPTION 'Client ownership mismatch' USING ERRCODE='42501';
  END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
  IF TG_OP='UPDATE' AND (NEW.id<>OLD.id OR NEW.created_at<>OLD.created_at) THEN
    RAISE EXCEPTION 'Client identity/order is immutable' USING ERRCODE='42501';
  END IF;
  IF NOT coachflow_private.has_pro(trainer) AND
    ((TG_OP='INSERT' AND NEW.color_label IS NOT NULL) OR
     (TG_OP='UPDATE' AND NEW.color_label IS DISTINCT FROM OLD.color_label)) THEN
    RAISE EXCEPTION 'Pro color labels are unavailable' USING ERRCODE='42501';
  END IF;
  IF TG_OP='INSERT' THEN
    NEW.created_at:=clock_timestamp();
    IF NOT coachflow_private.has_pro(trainer) AND NEW.is_active THEN
      IF e.policy_version='legacy' THEN
        IF (SELECT count(*) FROM public.clients WHERE trainer_id=trainer AND is_active)>=3 THEN
          RAISE EXCEPTION 'Free client limit reached' USING ERRCODE='42501';
        END IF;
      ELSE
        SELECT s::smallint INTO free_slot FROM generate_series(1,3) s WHERE NOT EXISTS(
          SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=trainer AND a.slot=s) ORDER BY s LIMIT 1;
        IF free_slot IS NULL THEN RAISE EXCEPTION 'Free client limit reached' USING ERRCODE='42501'; END IF;
        INSERT INTO public.trainer_client_access(trainer_id,client_id,slot) VALUES(trainer,NEW.id,free_slot);
      END IF;
    END IF;
  ELSIF NOT coachflow_private.has_pro(trainer) THEN
    IF OLD.is_active=false AND NEW.is_active=true THEN
      RAISE EXCEPTION 'Only new clients may fill a released Free slot' USING ERRCODE='42501';
    END IF;
    IF OLD.is_active AND NOT coachflow_private.can_client(OLD.id) THEN
      RAISE EXCEPTION 'Client is locked' USING ERRCODE='42501';
    END IF;

  END IF;
  IF TG_OP='UPDATE' AND OLD.is_active AND NOT NEW.is_active THEN
    UPDATE public.trainer_client_access SET slot=NULL,retired_at=clock_timestamp() WHERE trainer_id=trainer AND client_id=OLD.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_entitlement_client_guard BEFORE INSERT OR UPDATE ON public.clients
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_client();

CREATE FUNCTION coachflow_private.assert_workout_write(p_workout uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE w public.workouts;
BEGIN
  PERFORM coachflow_private.ensure_free_access(auth.uid());
  SELECT * INTO w FROM public.workouts WHERE id=p_workout AND trainer_id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout was not found or is unavailable' USING ERRCODE='P0001'; END IF;
  IF NOT coachflow_private.can_workout(p_workout) THEN
    RAISE EXCEPTION 'Workout access expired or unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT coachflow_private.can_client(w.client_id) AND
    (w.status='completed' OR EXISTS(SELECT 1 FROM public.workout_start_receipts WHERE workout_id=w.id AND finished_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Grace workout is already completed' USING ERRCODE='42501';
  END IF;
END $$;
CREATE FUNCTION coachflow_private.guard_workout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
  IF coachflow_private.deleting_own_account() THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
  IF trainer IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  IF TG_OP='INSERT' THEN
    IF NEW.trainer_id<>trainer OR NOT coachflow_private.can_client(NEW.client_id) THEN
      RAISE EXCEPTION 'Workout client is unavailable' USING ERRCODE='42501';
    END IF;
  ELSE
    PERFORM coachflow_private.assert_workout_write(OLD.id);
    IF TG_OP='DELETE' THEN
      IF NOT coachflow_private.can_client(OLD.client_id) THEN RAISE EXCEPTION 'Grace cannot delete workouts' USING ERRCODE='42501'; END IF;
      RETURN OLD;
    END IF;
    IF NEW.id<>OLD.id OR NEW.trainer_id<>OLD.trainer_id OR NEW.created_at<>OLD.created_at THEN
      RAISE EXCEPTION 'Workout identity is immutable' USING ERRCODE='42501';
    END IF;
    IF NOT coachflow_private.can_client(OLD.client_id) THEN
      IF NEW.client_id<>OLD.client_id OR NEW.template_id IS DISTINCT FROM OLD.template_id
        OR NEW.scheduled_date IS DISTINCT FROM OLD.scheduled_date OR NEW.scheduled_time IS DISTINCT FROM OLD.scheduled_time THEN
        RAISE EXCEPTION 'Grace only permits saving this workout' USING ERRCODE='42501';
      END IF;
    ELSIF NOT coachflow_private.can_client(NEW.client_id) THEN
      RAISE EXCEPTION 'Target client is locked' USING ERRCODE='42501';
    END IF;
    IF NEW.client_id<>OLD.client_id THEN DELETE FROM public.workout_start_receipts WHERE workout_id=OLD.id; END IF;
    IF NEW.status='completed' AND OLD.status<>'completed' THEN
      NEW.completed_at:=clock_timestamp();
      UPDATE public.workout_start_receipts SET finished_at=clock_timestamp() WHERE workout_id=OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_entitlement_workout_guard BEFORE INSERT OR UPDATE OR DELETE ON public.workouts
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_workout();

CREATE FUNCTION coachflow_private.guard_workout_child() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE previous_id uuid; next_id uuid;
BEGIN
 IF coachflow_private.deleting_own_account() THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF auth.uid() IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_TABLE_NAME='workout_exercise_sets' THEN
   IF TG_OP<>'INSERT' THEN SELECT workout_id INTO previous_id FROM public.workout_exercises WHERE id=OLD.workout_exercise_id; END IF;
   IF TG_OP<>'DELETE' THEN SELECT workout_id INTO next_id FROM public.workout_exercises WHERE id=NEW.workout_exercise_id; END IF;
 ELSE
   IF TG_OP<>'INSERT' THEN previous_id:=OLD.workout_id; END IF;
   IF TG_OP<>'DELETE' THEN next_id:=NEW.workout_id; END IF;
 END IF;
 IF TG_OP='DELETE' AND pg_trigger_depth()>1 AND (previous_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=previous_id)) THEN RETURN OLD; END IF;
 IF previous_id IS NOT NULL THEN PERFORM coachflow_private.assert_workout_write(previous_id); END IF;
 IF next_id IS NOT NULL THEN PERFORM coachflow_private.assert_workout_write(next_id); END IF;
 IF TG_OP='UPDATE' AND previous_id IS DISTINCT FROM next_id AND NOT (
   EXISTS(SELECT 1 FROM public.workouts WHERE id=previous_id AND coachflow_private.can_client(client_id))
   AND EXISTS(SELECT 1 FROM public.workouts WHERE id=next_id AND coachflow_private.can_client(client_id))) THEN
   RAISE EXCEPTION 'Workout child identity is immutable' USING ERRCODE='42501';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['workout_exercises','workout_exercise_sets','workout_exercise_groups','workout_exercise_group_slots'] LOOP
   EXECUTE format('CREATE TRIGGER aa_entitlement_child_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_workout_child()',t);
 END LOOP;
END $$;

CREATE FUNCTION public.list_my_clients() RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(trainer);
 RETURN QUERY SELECT
   CASE WHEN coachflow_private.can_client(c.id) THEN
     (to_jsonb(c) || jsonb_build_object('color_label',CASE WHEN coachflow_private.has_pro(trainer) THEN c.color_label ELSE NULL END,'access_locked',false))
   ELSE jsonb_build_object('id',c.id,'trainer_id',trainer,'first_name',c.first_name,'last_name',c.last_name,
     'is_active',c.is_active,'created_at',c.created_at,'access_locked',true,'color_label',NULL,
     'goal','','notes','','limitations','','weight',NULL,'measurement_notes','','photo_url',NULL)
   END
 FROM public.clients c WHERE c.trainer_id=trainer AND c.is_active ORDER BY c.created_at,c.id;
END $$;
CREATE FUNCTION public.get_my_client(p_client_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF NOT coachflow_private.can_client(p_client_id) THEN RETURN NULL; END IF;
 SELECT to_jsonb(c) || jsonb_build_object('color_label',CASE WHEN coachflow_private.my_pro() THEN c.color_label ELSE NULL END,'access_locked',false)
 INTO result FROM public.clients c WHERE c.id=p_client_id AND c.trainer_id=auth.uid();
 RETURN result;
END $$;
CREATE FUNCTION public.begin_workouts(p_workout_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid(); wid uuid; w public.workouts; receipt public.workout_start_receipts; e public.trainer_entitlements; n timestamptz;
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 IF p_workout_ids IS NULL OR cardinality(p_workout_ids) NOT BETWEEN 1 AND 32 OR array_position(p_workout_ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Invalid workout list' USING ERRCODE='23514'; END IF;
 PERFORM coachflow_private.ensure_free_access(trainer);
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
 FOR wid IN SELECT DISTINCT unnest(p_workout_ids) ORDER BY 1 LOOP
   SELECT * INTO w FROM public.workouts WHERE id=wid AND trainer_id=trainer FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Workout not found' USING ERRCODE='42501'; END IF;
   IF w.status='completed' THEN
     IF NOT coachflow_private.can_workout(wid) THEN RAISE EXCEPTION 'Workout unavailable' USING ERRCODE='42501'; END IF;
     CONTINUE;
   END IF;
   SELECT * INTO receipt FROM public.workout_start_receipts WHERE workout_id=wid;
   IF FOUND THEN
     IF NOT coachflow_private.can_workout(wid) THEN RAISE EXCEPTION 'Workout completion window expired' USING ERRCODE='42501'; END IF;
     CONTINUE;
   END IF;
   IF NOT coachflow_private.can_client(w.client_id) THEN RAISE EXCEPTION 'Cannot start workout for locked client' USING ERRCODE='42501'; END IF;
   n:=clock_timestamp();
   INSERT INTO public.workout_start_receipts(workout_id,trainer_id,client_id,started_at,trial_ends_at,completion_deadline)
   VALUES(wid,trainer,w.client_id,n,
     CASE WHEN n<e.trial_ends_at THEN e.trial_ends_at END,
     CASE WHEN n<e.trial_ends_at THEN e.trial_ends_at+interval '3 hours' END);
 END LOOP;
 RETURN jsonb_build_object('server_now',clock_timestamp(),'trial_ends_at',e.trial_ends_at,
   'completion_deadlines',(SELECT jsonb_object_agg(workout_id::text,completion_deadline)
    FROM public.workout_start_receipts WHERE trainer_id=trainer AND workout_id=ANY(p_workout_ids)));
END $$;

-- Preserve all historical atomic implementations and default parameters.
ALTER FUNCTION public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz)
 RENAME TO save_workout_plan_atomic_m37_base;
ALTER FUNCTION public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)
 RENAME TO reschedule_workout_atomic_m37_base;
ALTER FUNCTION public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])
 RENAME TO replace_remaining_workout_sets_atomic_m37_base;
CREATE FUNCTION public.save_workout_plan_atomic(
 p_workout_id uuid,p_template_id uuid,p_client_id uuid,p_name text,p_scheduled_date date,
 p_scheduled_time time without time zone,p_entries jsonb,p_expected_updated_at timestamptz DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF p_workout_id IS NULL THEN
   IF NOT coachflow_private.can_client(p_client_id) THEN RAISE EXCEPTION 'Workout client is unavailable' USING ERRCODE='23514'; END IF;
 ELSE PERFORM coachflow_private.assert_workout_write(p_workout_id); END IF;
 IF p_template_id IS NOT NULL AND NOT coachflow_private.can_template(p_template_id) AND NOT (
   p_workout_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND trainer_id=auth.uid()
    AND template_id=p_template_id AND client_id=p_client_id AND coachflow_private.can_workout(id))) THEN
   RAISE EXCEPTION 'Workout template is unavailable' USING ERRCODE='23514';
 END IF;
 RETURN public.save_workout_plan_atomic_m37_base(p_workout_id,p_template_id,p_client_id,p_name,p_scheduled_date,p_scheduled_time,p_entries,p_expected_updated_at);
END $$;
CREATE FUNCTION public.reschedule_workout_atomic(
 p_workout_id uuid,p_scheduled_date date,p_scheduled_time time without time zone,
 p_update_time boolean DEFAULT true,p_name text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.assert_workout_write(p_workout_id);
 IF NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND coachflow_private.can_client(client_id)) THEN
   RAISE EXCEPTION 'Grace cannot reschedule workouts' USING ERRCODE='42501';
 END IF;
 RETURN public.reschedule_workout_atomic_m37_base(p_workout_id,p_scheduled_date,p_scheduled_time,p_update_time,p_name);
END $$;
CREATE FUNCTION public.replace_remaining_workout_sets_atomic(
 p_workout_exercise_id uuid,p_replacement_exercise_id uuid,p_ordered_workout_exercise_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE wid uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT x.workout_id INTO wid FROM public.workout_exercises x JOIN public.workouts w ON w.id=x.workout_id
  WHERE x.id=p_workout_exercise_id AND w.trainer_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise was not found or is unavailable' USING ERRCODE='P0001'; END IF;
 PERFORM coachflow_private.assert_workout_write(wid);
 RETURN public.replace_remaining_workout_sets_atomic_m37_base(p_workout_exercise_id,p_replacement_exercise_id,p_ordered_workout_exercise_ids);
END $$;
REVOKE ALL ON FUNCTION public.save_workout_plan_atomic_m37_base(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic_m37_base(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic_m37_base(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION coachflow_private.guard_client(),coachflow_private.guard_workout(),
 coachflow_private.guard_workout_child(),coachflow_private.assert_workout_write(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.list_my_clients(),public.get_my_client(uuid),public.begin_workouts(uuid[]),
 public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_clients(),public.get_my_client(uuid),public.begin_workouts(uuid[]),
 public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[]) TO authenticated;

CREATE FUNCTION public.archive_my_client(p_client_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF NOT coachflow_private.can_client(p_client_id) THEN RAISE EXCEPTION 'Client locked' USING ERRCODE='42501'; END IF;
 UPDATE public.clients SET is_active=false WHERE id=p_client_id AND trainer_id=auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.archive_my_client(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.archive_my_client(uuid) TO authenticated;

-- The old UPDATE policy resolves client ownership through visible client rows.
-- A workout-scoped grace receipt must not expose that client's profile.
-- Keep its canonical reference checks in a narrow definer helper instead.
CREATE FUNCTION coachflow_private.valid_workout_targets(p_workout uuid,p_client uuid,p_template uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.clients WHERE id=p_client AND trainer_id=auth.uid())
 AND (p_template IS NULL OR EXISTS(
   SELECT 1 FROM public.workout_templates t WHERE t.id=p_template
   AND ((t.trainer_id=auth.uid() AND NOT t.is_global AND lower(btrim(t.category))<>'global')
     OR (t.trainer_id IS NULL AND t.is_global))
   AND (coachflow_private.can_template(t.id) OR EXISTS(
     SELECT 1 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=auth.uid()
       AND w.client_id=p_client AND w.template_id=p_template AND coachflow_private.can_workout(w.id)
       AND NOT coachflow_private.can_client(w.client_id)))
 ));
$$;
REVOKE ALL ON FUNCTION coachflow_private.valid_workout_targets(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.valid_workout_targets(uuid,uuid,uuid) TO authenticated;
DROP POLICY "Trainers update own workouts" ON public.workouts;
CREATE POLICY "Trainers update own workouts" ON public.workouts FOR UPDATE TO authenticated
 USING(trainer_id=(SELECT auth.uid()))
 WITH CHECK(trainer_id=(SELECT auth.uid()) AND coachflow_private.valid_workout_targets(id,client_id,template_id));

$cf_release_source_1$]);

NOTIFY pgrst, 'reload schema';
COMMIT;
