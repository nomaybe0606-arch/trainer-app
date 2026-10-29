-- M35 -> M41 candidate. Requires approved backup, compatible clients and maintenance gate.
-- Requires fresh read-only identity/ledger/schema/beta preflight, retained backup, tested client bridge,
-- an enforced writer/signup maintenance window, and explicit approval of these exact hashes.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='120s';
LOCK TABLE supabase_migrations.schema_migrations IN EXCLUSIVE MODE;
DO $cf_preflight$
BEGIN
 IF (SELECT array_agg(version::text ORDER BY version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM ARRAY['20260526000000','20260526143855','20260526145349','20260526200005','20260527214335','20260606124401','20260630120000','20260630123000','20260701090000','20260704120000','20260705130000','20260705143000','20260705160000','20260706120000','20260706121000','20260707190000','20260710160000','20260713120000','20260716120000','20260716130000','20260716131000','20260718120000','20260723120000','20260729120000','20260809120000','20260809150000','20260809170000','20260812120000','20260813120000','20260904120000','20260904130000','20260906120000','20260908120000','20260910120000','20260914120000']::text[] THEN RAISE EXCEPTION 'Expected exact M1-M35 ledger; stop without replay or repair';END IF;
 IF to_regnamespace('coachflow_private') IS NOT NULL OR to_regclass('public.trainer_entitlements') IS NOT NULL OR to_regclass('public.trainer_referral_codes') IS NOT NULL THEN RAISE EXCEPTION 'Trial/referral objects already present; stop for drift review';END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id='2e4e401d-e804-438e-ad89-40d616e3dda4'::uuid) THEN RAISE EXCEPTION 'Expected verified beta identity absent; stop';END IF;
END $cf_preflight$;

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

INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES('20261010120000','pro_trial_entitlements',ARRAY[$cf_m39_source_0$-- M36. Add server-owned entitlement sources; do not issue trials to existing users.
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
$cf_m39_source_0$]);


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

INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES('20261010130000','enforce_pro_trial_access',ARRAY[$cf_m39_source_1$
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
$cf_m39_source_1$]);

-- M38: referral time is an entitlement source, never a separate plan.
-- Apply M38/M39 together, only after M37. No client write privileges.
ALTER TABLE public.trainer_entitlements DROP CONSTRAINT trainer_entitlements_policy_version_check;
ALTER TABLE public.trainer_entitlements ADD CONSTRAINT trainer_entitlements_policy_version_check
 CHECK(policy_version IN ('legacy','trial14','referral'));
CREATE TABLE public.trainer_referral_wallets(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 remaining_seconds numeric NOT NULL DEFAULT 0 CHECK(remaining_seconds>=0),
 accounted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.trainer_referral_wallets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trainer_referral_wallets FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.trainer_referral_wallets TO service_role;

CREATE FUNCTION coachflow_private.uncovered_seconds(e public.trainer_entitlements,a timestamptz,b timestamptz)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE t numeric:=0;p numeric:=0;o numeric:=0;
BEGIN
 IF b<=a THEN RETURN 0; END IF;
 IF e.trial_started_at IS NOT NULL THEN
  t:=GREATEST(0,extract(epoch FROM LEAST(b,e.trial_ends_at)-GREATEST(a,e.trial_started_at)));
 END IF;
 IF e.pro_source IS NOT NULL THEN
  p:=GREATEST(0,extract(epoch FROM LEAST(b,COALESCE(e.pro_valid_until,'infinity'::timestamptz))-GREATEST(a,e.pro_valid_from)));
  IF e.trial_started_at IS NOT NULL THEN
   o:=GREATEST(0,extract(epoch FROM LEAST(b,e.trial_ends_at,COALESCE(e.pro_valid_until,'infinity'::timestamptz))-GREATEST(a,e.trial_started_at,e.pro_valid_from)));
  END IF;
 END IF;
 RETURN GREATEST(0,extract(epoch FROM b-a)-t-p+o);
END $$;
CREATE FUNCTION coachflow_private.referral_seconds(p_trainer uuid,p_now timestamptz DEFAULT clock_timestamp())
RETURNS numeric LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE((SELECT GREATEST(0,w.remaining_seconds-coachflow_private.uncovered_seconds(e,w.accounted_at,p_now))
 FROM public.trainer_referral_wallets w JOIN public.trainer_entitlements e USING(trainer_id) WHERE w.trainer_id=p_trainer),0);
$$;
CREATE FUNCTION coachflow_private.settle_referral_wallet(p_trainer uuid,p_now timestamptz,e public.trainer_entitlements)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE public.trainer_referral_wallets w SET remaining_seconds=GREATEST(0,w.remaining_seconds-coachflow_private.uncovered_seconds(e,w.accounted_at,p_now)),accounted_at=p_now
 WHERE trainer_id=p_trainer AND accounted_at<=p_now;
$$;
CREATE FUNCTION coachflow_private.referral_coverage_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n timestamptz:=statement_timestamp(); balance numeric;
BEGIN
 SELECT remaining_seconds INTO balance FROM public.trainer_referral_wallets WHERE trainer_id=OLD.trainer_id FOR UPDATE;
 IF COALESCE(balance,0)>0 THEN
  IF (NEW.pro_source,NEW.pro_valid_from,NEW.pro_valid_until) IS DISTINCT FROM (OLD.pro_source,OLD.pro_valid_from,OLD.pro_valid_until)
   AND NEW.pro_source IS NOT NULL AND NEW.pro_valid_from<n AND
   (NEW.pro_source IS DISTINCT FROM OLD.pro_source OR NEW.pro_valid_from IS DISTINCT FROM OLD.pro_valid_from
    OR LEAST(COALESCE(OLD.pro_valid_until,'infinity'),COALESCE(NEW.pro_valid_until,'infinity'))<n) THEN
   RAISE EXCEPTION 'Backdated Pro coverage requires explicit bonus reconciliation' USING ERRCODE='22023';
  END IF;
  IF (NEW.trial_started_at,NEW.trial_ends_at) IS DISTINCT FROM (OLD.trial_started_at,OLD.trial_ends_at)
   AND NEW.trial_started_at<n AND LEAST(OLD.trial_ends_at,NEW.trial_ends_at)<n THEN
   RAISE EXCEPTION 'Backdated Trial coverage requires explicit bonus reconciliation' USING ERRCODE='22023';
  END IF;
 END IF;
 PERFORM coachflow_private.settle_referral_wallet(OLD.trainer_id,n,OLD);
 RETURN NEW;
END $$;
CREATE TRIGGER referral_coverage_before_change BEFORE UPDATE ON public.trainer_entitlements
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_coverage_change();
CREATE FUNCTION coachflow_private.has_pro_at(p_trainer uuid,p_now timestamptz) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE((SELECT (e.trial_started_at<=p_now AND p_now<e.trial_ends_at)
 OR (e.pro_source IS NOT NULL AND e.pro_valid_from<=p_now AND (e.pro_valid_until IS NULL OR p_now<e.pro_valid_until))
 FROM public.trainer_entitlements e WHERE trainer_id=p_trainer),false) OR coachflow_private.referral_seconds(p_trainer,p_now)>0;
$$;
CREATE OR REPLACE FUNCTION coachflow_private.has_pro(p_trainer uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coachflow_private.has_pro_at(p_trainer,clock_timestamp());
$$;
-- Continuous coverage horizon: bonuses fill only gaps in Trial/external Pro.
CREATE FUNCTION coachflow_private.pro_access_until(p_trainer uuid,p_now timestamptz DEFAULT clock_timestamp())
RETURNS timestamptz LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e public.trainer_entitlements; cursor_at timestamptz:=p_now; cover_end timestamptz; next_start timestamptz; bonus numeric; gap numeric;
BEGIN
 SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=p_trainer;
 IF NOT FOUND THEN RETURN p_now; END IF;
 bonus:=coachflow_private.referral_seconds(p_trainer,p_now);
 LOOP
  IF e.pro_source IS NOT NULL AND e.pro_valid_from<=cursor_at AND e.pro_valid_until IS NULL THEN RETURN NULL; END IF;
  cover_end:=cursor_at;
  IF e.trial_started_at<=cursor_at AND cursor_at<e.trial_ends_at THEN cover_end:=e.trial_ends_at; END IF;
  IF e.pro_source IS NOT NULL AND e.pro_valid_from<=cursor_at AND cursor_at<e.pro_valid_until THEN cover_end:=GREATEST(cover_end,e.pro_valid_until); END IF;
  IF cover_end>cursor_at THEN cursor_at:=cover_end;CONTINUE; END IF;
  SELECT min(s) INTO next_start FROM (VALUES(e.trial_started_at),(CASE WHEN e.pro_source IS NOT NULL THEN e.pro_valid_from END)) v(s) WHERE s>cursor_at;
  IF bonus<=0 THEN RETURN cursor_at; END IF;
  IF next_start IS NULL THEN RETURN cursor_at+(bonus::text||' seconds')::interval; END IF;
  gap:=extract(epoch FROM next_start-cursor_at);
  IF bonus<gap THEN RETURN cursor_at+(bonus::text||' seconds')::interval; END IF;
  bonus:=bonus-gap;cursor_at:=next_start;
 END LOOP;
EXCEPTION WHEN datetime_field_overflow OR interval_field_overflow THEN
 -- Unbounded numeric balance remains authoritative; no representable finite timestamp.
 RETURN NULL;
END $$;
ALTER FUNCTION public.get_my_entitlement() RENAME TO get_my_entitlement_m38_base;
REVOKE ALL ON FUNCTION public.get_my_entitlement_m38_base() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_my_entitlement() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; e public.trainer_entitlements; n timestamptz:=clock_timestamp(); source text; amount numeric;
BEGIN
 result:=public.get_my_entitlement_m38_base();
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=auth.uid();
 n:=clock_timestamp();amount:=coachflow_private.referral_seconds(auth.uid(),n);
 IF e.trial_started_at<=n AND n<e.trial_ends_at THEN source:='trial';
 ELSIF e.pro_source IS NOT NULL AND e.pro_valid_from<=n AND (e.pro_valid_until IS NULL OR n<e.pro_valid_until) THEN source:=e.pro_source;
 ELSIF amount>0 THEN source:='referral'; END IF;
 RETURN result||jsonb_build_object('plan',CASE WHEN source IS NULL THEN 'free' ELSE 'pro' END,'source',source,
 'server_now',n,'pro_access_ends_at',coachflow_private.pro_access_until(auth.uid(),n),
 'referral_remaining_seconds',amount::text,'referral_remaining_days',ceil(amount/86400)::text);
END $$;
ALTER FUNCTION public.begin_workouts(uuid[]) RENAME TO begin_workouts_m38_base;
REVOKE ALL ON FUNCTION public.begin_workouts_m38_base(uuid[]) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.begin_workouts(p_workout_ids uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE prior uuid[]; result jsonb; horizon timestamptz; receipt public.workout_start_receipts;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.trainer_entitlements WHERE trainer_id=auth.uid() FOR UPDATE;
 SELECT array_agg(workout_id) INTO prior FROM public.workout_start_receipts WHERE trainer_id=auth.uid() AND workout_id=ANY(p_workout_ids);
 result:=public.begin_workouts_m38_base(p_workout_ids);
 FOR receipt IN SELECT * FROM public.workout_start_receipts WHERE trainer_id=auth.uid()
  AND workout_id=ANY(p_workout_ids) AND NOT(workout_id=ANY(COALESCE(prior,'{}'::uuid[]))) LOOP
  -- Use the authenticated receipt's start instant, never the later RPC response time.
  horizon:=NULL;
  IF coachflow_private.has_pro_at(auth.uid(),receipt.started_at) THEN
   horizon:=coachflow_private.pro_access_until(auth.uid(),receipt.started_at);
  END IF;
  UPDATE public.workout_start_receipts SET trial_ends_at=horizon,completion_deadline=horizon+interval '3 hours' WHERE workout_id=receipt.workout_id;
 END LOOP;
 RETURN result||jsonb_build_object('completion_deadlines',
 (SELECT jsonb_object_agg(workout_id::text,completion_deadline) FROM public.workout_start_receipts WHERE trainer_id=auth.uid() AND workout_id=ANY(p_workout_ids)));
END $$;
ALTER FUNCTION public.claim_trial_notice() RENAME TO claim_trial_notice_m38_base;
REVOKE ALL ON FUNCTION public.claim_trial_notice_m38_base() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.claim_trial_notice() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e public.trainer_entitlements; horizon timestamptz;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=auth.uid();
 horizon:=coachflow_private.pro_access_until(auth.uid());
 IF coachflow_private.referral_seconds(auth.uid())>0 AND (horizon IS NULL OR horizon>e.trial_ends_at) THEN RETURN NULL; END IF;
 RETURN public.claim_trial_notice_m38_base();
END $$;
REVOKE ALL ON FUNCTION public.get_my_entitlement(),public.begin_workouts(uuid[]),public.claim_trial_notice() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_entitlement(),public.begin_workouts(uuid[]),public.claim_trial_notice() TO authenticated;
REVOKE ALL ON FUNCTION coachflow_private.uncovered_seconds(public.trainer_entitlements,timestamptz,timestamptz),
 coachflow_private.referral_seconds(uuid,timestamptz),coachflow_private.settle_referral_wallet(uuid,timestamptz,public.trainer_entitlements),
 coachflow_private.referral_coverage_change(),coachflow_private.pro_access_until(uuid,timestamptz),coachflow_private.has_pro_at(uuid,timestamptz) FROM PUBLIC,anon,authenticated;

INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES('20261024120000','referral_entitlements',ARRAY[$cf_m39_source_2$-- M38: referral time is an entitlement source, never a separate plan.
-- Apply M38/M39 together, only after M37. No client write privileges.
ALTER TABLE public.trainer_entitlements DROP CONSTRAINT trainer_entitlements_policy_version_check;
ALTER TABLE public.trainer_entitlements ADD CONSTRAINT trainer_entitlements_policy_version_check
 CHECK(policy_version IN ('legacy','trial14','referral'));
CREATE TABLE public.trainer_referral_wallets(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 remaining_seconds numeric NOT NULL DEFAULT 0 CHECK(remaining_seconds>=0),
 accounted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.trainer_referral_wallets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trainer_referral_wallets FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.trainer_referral_wallets TO service_role;

CREATE FUNCTION coachflow_private.uncovered_seconds(e public.trainer_entitlements,a timestamptz,b timestamptz)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE t numeric:=0;p numeric:=0;o numeric:=0;
BEGIN
 IF b<=a THEN RETURN 0; END IF;
 IF e.trial_started_at IS NOT NULL THEN
  t:=GREATEST(0,extract(epoch FROM LEAST(b,e.trial_ends_at)-GREATEST(a,e.trial_started_at)));
 END IF;
 IF e.pro_source IS NOT NULL THEN
  p:=GREATEST(0,extract(epoch FROM LEAST(b,COALESCE(e.pro_valid_until,'infinity'::timestamptz))-GREATEST(a,e.pro_valid_from)));
  IF e.trial_started_at IS NOT NULL THEN
   o:=GREATEST(0,extract(epoch FROM LEAST(b,e.trial_ends_at,COALESCE(e.pro_valid_until,'infinity'::timestamptz))-GREATEST(a,e.trial_started_at,e.pro_valid_from)));
  END IF;
 END IF;
 RETURN GREATEST(0,extract(epoch FROM b-a)-t-p+o);
END $$;
CREATE FUNCTION coachflow_private.referral_seconds(p_trainer uuid,p_now timestamptz DEFAULT clock_timestamp())
RETURNS numeric LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE((SELECT GREATEST(0,w.remaining_seconds-coachflow_private.uncovered_seconds(e,w.accounted_at,p_now))
 FROM public.trainer_referral_wallets w JOIN public.trainer_entitlements e USING(trainer_id) WHERE w.trainer_id=p_trainer),0);
$$;
CREATE FUNCTION coachflow_private.settle_referral_wallet(p_trainer uuid,p_now timestamptz,e public.trainer_entitlements)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE public.trainer_referral_wallets w SET remaining_seconds=GREATEST(0,w.remaining_seconds-coachflow_private.uncovered_seconds(e,w.accounted_at,p_now)),accounted_at=p_now
 WHERE trainer_id=p_trainer AND accounted_at<=p_now;
$$;
CREATE FUNCTION coachflow_private.referral_coverage_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n timestamptz:=statement_timestamp(); balance numeric;
BEGIN
 SELECT remaining_seconds INTO balance FROM public.trainer_referral_wallets WHERE trainer_id=OLD.trainer_id FOR UPDATE;
 IF COALESCE(balance,0)>0 THEN
  IF (NEW.pro_source,NEW.pro_valid_from,NEW.pro_valid_until) IS DISTINCT FROM (OLD.pro_source,OLD.pro_valid_from,OLD.pro_valid_until)
   AND NEW.pro_source IS NOT NULL AND NEW.pro_valid_from<n AND
   (NEW.pro_source IS DISTINCT FROM OLD.pro_source OR NEW.pro_valid_from IS DISTINCT FROM OLD.pro_valid_from
    OR LEAST(COALESCE(OLD.pro_valid_until,'infinity'),COALESCE(NEW.pro_valid_until,'infinity'))<n) THEN
   RAISE EXCEPTION 'Backdated Pro coverage requires explicit bonus reconciliation' USING ERRCODE='22023';
  END IF;
  IF (NEW.trial_started_at,NEW.trial_ends_at) IS DISTINCT FROM (OLD.trial_started_at,OLD.trial_ends_at)
   AND NEW.trial_started_at<n AND LEAST(OLD.trial_ends_at,NEW.trial_ends_at)<n THEN
   RAISE EXCEPTION 'Backdated Trial coverage requires explicit bonus reconciliation' USING ERRCODE='22023';
  END IF;
 END IF;
 PERFORM coachflow_private.settle_referral_wallet(OLD.trainer_id,n,OLD);
 RETURN NEW;
END $$;
CREATE TRIGGER referral_coverage_before_change BEFORE UPDATE ON public.trainer_entitlements
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_coverage_change();
CREATE FUNCTION coachflow_private.has_pro_at(p_trainer uuid,p_now timestamptz) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE((SELECT (e.trial_started_at<=p_now AND p_now<e.trial_ends_at)
 OR (e.pro_source IS NOT NULL AND e.pro_valid_from<=p_now AND (e.pro_valid_until IS NULL OR p_now<e.pro_valid_until))
 FROM public.trainer_entitlements e WHERE trainer_id=p_trainer),false) OR coachflow_private.referral_seconds(p_trainer,p_now)>0;
$$;
CREATE OR REPLACE FUNCTION coachflow_private.has_pro(p_trainer uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coachflow_private.has_pro_at(p_trainer,clock_timestamp());
$$;
-- Continuous coverage horizon: bonuses fill only gaps in Trial/external Pro.
CREATE FUNCTION coachflow_private.pro_access_until(p_trainer uuid,p_now timestamptz DEFAULT clock_timestamp())
RETURNS timestamptz LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e public.trainer_entitlements; cursor_at timestamptz:=p_now; cover_end timestamptz; next_start timestamptz; bonus numeric; gap numeric;
BEGIN
 SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=p_trainer;
 IF NOT FOUND THEN RETURN p_now; END IF;
 bonus:=coachflow_private.referral_seconds(p_trainer,p_now);
 LOOP
  IF e.pro_source IS NOT NULL AND e.pro_valid_from<=cursor_at AND e.pro_valid_until IS NULL THEN RETURN NULL; END IF;
  cover_end:=cursor_at;
  IF e.trial_started_at<=cursor_at AND cursor_at<e.trial_ends_at THEN cover_end:=e.trial_ends_at; END IF;
  IF e.pro_source IS NOT NULL AND e.pro_valid_from<=cursor_at AND cursor_at<e.pro_valid_until THEN cover_end:=GREATEST(cover_end,e.pro_valid_until); END IF;
  IF cover_end>cursor_at THEN cursor_at:=cover_end;CONTINUE; END IF;
  SELECT min(s) INTO next_start FROM (VALUES(e.trial_started_at),(CASE WHEN e.pro_source IS NOT NULL THEN e.pro_valid_from END)) v(s) WHERE s>cursor_at;
  IF bonus<=0 THEN RETURN cursor_at; END IF;
  IF next_start IS NULL THEN RETURN cursor_at+(bonus::text||' seconds')::interval; END IF;
  gap:=extract(epoch FROM next_start-cursor_at);
  IF bonus<gap THEN RETURN cursor_at+(bonus::text||' seconds')::interval; END IF;
  bonus:=bonus-gap;cursor_at:=next_start;
 END LOOP;
EXCEPTION WHEN datetime_field_overflow OR interval_field_overflow THEN
 -- Unbounded numeric balance remains authoritative; no representable finite timestamp.
 RETURN NULL;
END $$;
ALTER FUNCTION public.get_my_entitlement() RENAME TO get_my_entitlement_m38_base;
REVOKE ALL ON FUNCTION public.get_my_entitlement_m38_base() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_my_entitlement() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; e public.trainer_entitlements; n timestamptz:=clock_timestamp(); source text; amount numeric;
BEGIN
 result:=public.get_my_entitlement_m38_base();
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=auth.uid();
 n:=clock_timestamp();amount:=coachflow_private.referral_seconds(auth.uid(),n);
 IF e.trial_started_at<=n AND n<e.trial_ends_at THEN source:='trial';
 ELSIF e.pro_source IS NOT NULL AND e.pro_valid_from<=n AND (e.pro_valid_until IS NULL OR n<e.pro_valid_until) THEN source:=e.pro_source;
 ELSIF amount>0 THEN source:='referral'; END IF;
 RETURN result||jsonb_build_object('plan',CASE WHEN source IS NULL THEN 'free' ELSE 'pro' END,'source',source,
 'server_now',n,'pro_access_ends_at',coachflow_private.pro_access_until(auth.uid(),n),
 'referral_remaining_seconds',amount::text,'referral_remaining_days',ceil(amount/86400)::text);
END $$;
ALTER FUNCTION public.begin_workouts(uuid[]) RENAME TO begin_workouts_m38_base;
REVOKE ALL ON FUNCTION public.begin_workouts_m38_base(uuid[]) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.begin_workouts(p_workout_ids uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE prior uuid[]; result jsonb; horizon timestamptz; receipt public.workout_start_receipts;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.trainer_entitlements WHERE trainer_id=auth.uid() FOR UPDATE;
 SELECT array_agg(workout_id) INTO prior FROM public.workout_start_receipts WHERE trainer_id=auth.uid() AND workout_id=ANY(p_workout_ids);
 result:=public.begin_workouts_m38_base(p_workout_ids);
 FOR receipt IN SELECT * FROM public.workout_start_receipts WHERE trainer_id=auth.uid()
  AND workout_id=ANY(p_workout_ids) AND NOT(workout_id=ANY(COALESCE(prior,'{}'::uuid[]))) LOOP
  -- Use the authenticated receipt's start instant, never the later RPC response time.
  horizon:=NULL;
  IF coachflow_private.has_pro_at(auth.uid(),receipt.started_at) THEN
   horizon:=coachflow_private.pro_access_until(auth.uid(),receipt.started_at);
  END IF;
  UPDATE public.workout_start_receipts SET trial_ends_at=horizon,completion_deadline=horizon+interval '3 hours' WHERE workout_id=receipt.workout_id;
 END LOOP;
 RETURN result||jsonb_build_object('completion_deadlines',
 (SELECT jsonb_object_agg(workout_id::text,completion_deadline) FROM public.workout_start_receipts WHERE trainer_id=auth.uid() AND workout_id=ANY(p_workout_ids)));
END $$;
ALTER FUNCTION public.claim_trial_notice() RENAME TO claim_trial_notice_m38_base;
REVOKE ALL ON FUNCTION public.claim_trial_notice_m38_base() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.claim_trial_notice() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e public.trainer_entitlements; horizon timestamptz;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=auth.uid();
 horizon:=coachflow_private.pro_access_until(auth.uid());
 IF coachflow_private.referral_seconds(auth.uid())>0 AND (horizon IS NULL OR horizon>e.trial_ends_at) THEN RETURN NULL; END IF;
 RETURN public.claim_trial_notice_m38_base();
END $$;
REVOKE ALL ON FUNCTION public.get_my_entitlement(),public.begin_workouts(uuid[]),public.claim_trial_notice() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_entitlement(),public.begin_workouts(uuid[]),public.claim_trial_notice() TO authenticated;
REVOKE ALL ON FUNCTION coachflow_private.uncovered_seconds(public.trainer_entitlements,timestamptz,timestamptz),
 coachflow_private.referral_seconds(uuid,timestamptz),coachflow_private.settle_referral_wallet(uuid,timestamptz,public.trainer_entitlements),
 coachflow_private.referral_coverage_change(),coachflow_private.pro_access_until(uuid,timestamptz),coachflow_private.has_pro_at(uuid,timestamptz) FROM PUBLIC,anon,authenticated;
$cf_m39_source_2$]);

-- M39: registration-only referral attribution and transactionally earned rewards.
LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE public.trainer_referral_codes(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 code text NOT NULL UNIQUE CHECK(code ~ '^[A-F0-9]{12}$')
);
CREATE TABLE public.trainer_referrals(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 inviter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 invitee_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
 bound_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 rewarded_at timestamptz,
 CHECK(invitee_id IS NULL OR invitee_id<>inviter_id)
);
CREATE INDEX trainer_referrals_inviter_idx ON public.trainer_referrals(inviter_id,bound_at DESC,id DESC);
CREATE TABLE public.referral_client_events(
 referral_id uuid NOT NULL REFERENCES public.trainer_referrals(id) ON DELETE CASCADE,
 client_id uuid PRIMARY KEY,
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX referral_client_progress_idx ON public.referral_client_events(referral_id);
CREATE TABLE public.referral_workout_events(
 referral_id uuid NOT NULL REFERENCES public.trainer_referrals(id) ON DELETE CASCADE,
 workout_id uuid PRIMARY KEY,
 first_finished_at timestamptz NOT NULL,
 completed_on date NOT NULL,
 qualifying boolean NOT NULL
);
CREATE INDEX referral_workout_progress_idx ON public.referral_workout_events(referral_id,completed_on) WHERE qualifying;
CREATE TABLE public.referral_reward_ledger(
 operation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 referral_id uuid NOT NULL UNIQUE REFERENCES public.trainer_referrals(id) ON DELETE CASCADE,
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 days numeric NOT NULL CHECK(days=10),
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX referral_reward_trainer_idx ON public.referral_reward_ledger(trainer_id);
DO $$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['trainer_referral_codes','trainer_referrals','referral_client_events','referral_workout_events','referral_reward_ledger'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',name);
  EXECUTE format('GRANT ALL ON public.%I TO service_role',name);
 END LOOP;
END $$;
CREATE FUNCTION coachflow_private.referral_create_code(p_trainer uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result text;
BEGIN
 LOOP
  SELECT code INTO result FROM public.trainer_referral_codes WHERE trainer_id=p_trainer;
  IF FOUND THEN RETURN result; END IF;
  result:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  BEGIN
   INSERT INTO public.trainer_referral_codes(trainer_id,code) VALUES(p_trainer,result);
   RETURN result;
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
 END LOOP;
END $$;
-- Existing accounts receive only codes, not Trial or retroactive attribution.
DO $$ DECLARE trainer uuid; BEGIN
 FOR trainer IN SELECT id FROM auth.users LOOP PERFORM coachflow_private.referral_create_code(trainer); END LOOP;
END $$;
CREATE FUNCTION coachflow_private.referral_register() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE supplied text:=upper(btrim(COALESCE(NEW.raw_user_meta_data->>'referral_code',''))); inviter uuid;
BEGIN
 PERFORM coachflow_private.referral_create_code(NEW.id);
 IF supplied='' THEN RETURN NEW; END IF;
 SELECT trainer_id INTO inviter FROM public.trainer_referral_codes WHERE code=supplied;
 IF NOT FOUND OR inviter=NEW.id THEN RAISE EXCEPTION 'Invalid referral code' USING ERRCODE='23514'; END IF;
 INSERT INTO public.trainer_referrals(inviter_id,invitee_id) VALUES(inviter,NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER referral_on_auth_registration AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_register();
CREATE FUNCTION public.validate_referral_code(p_code text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT length(p_code)<=12 AND EXISTS(SELECT 1 FROM public.trainer_referral_codes WHERE code=upper(btrim(p_code)));
$$;
CREATE FUNCTION coachflow_private.referral_progress(p_id uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('clients',LEAST(2,(SELECT count(*) FROM public.referral_client_events WHERE referral_id=p_id)),
 'workouts',LEAST(5,count(*)),'days',LEAST(3,count(DISTINCT x.completed_on)))
 FROM public.referral_workout_events x JOIN public.trainer_referrals r ON r.id=x.referral_id
 JOIN public.workouts w ON w.id=x.workout_id AND w.trainer_id=r.invitee_id AND w.status='completed'
 WHERE x.referral_id=p_id AND x.qualifying;
$$;
CREATE FUNCTION coachflow_private.referral_award(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r public.trainer_referrals; e public.trainer_entitlements; progress jsonb; n timestamptz; operation uuid;
BEGIN
 SELECT * INTO r FROM public.trainer_referrals WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.rewarded_at IS NOT NULL OR r.invitee_id IS NULL THEN RETURN; END IF;
 progress:=coachflow_private.referral_progress(r.id);
 IF (progress->>'clients')::int<2 OR (progress->>'workouts')::int<5 OR (progress->>'days')::int<3 THEN RETURN; END IF;
 -- Lock order: invitee (existing M37 guard), relation, then older inviter and wallet.
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=r.inviter_id FOR UPDATE;
 n:=clock_timestamp();
 INSERT INTO public.referral_reward_ledger(referral_id,trainer_id,days,granted_at) VALUES(r.id,r.inviter_id,10,n)
 ON CONFLICT(referral_id) DO NOTHING RETURNING operation_id INTO operation;
 IF operation IS NULL THEN RETURN; END IF;
 INSERT INTO public.trainer_referral_wallets(trainer_id,accounted_at) VALUES(r.inviter_id,n) ON CONFLICT DO NOTHING;
 PERFORM coachflow_private.settle_referral_wallet(r.inviter_id,n,e);
 UPDATE public.trainer_referral_wallets SET remaining_seconds=remaining_seconds+864000 WHERE trainer_id=r.inviter_id;
 IF e.policy_version='legacy' THEN UPDATE public.trainer_entitlements SET policy_version='referral' WHERE trainer_id=r.inviter_id; END IF;
 UPDATE public.trainer_referrals SET rewarded_at=n WHERE id=r.id;
END $$;
CREATE FUNCTION coachflow_private.referral_observe_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE relation uuid;
BEGIN
 IF auth.uid() IS DISTINCT FROM NEW.trainer_id THEN RETURN NEW; END IF;
 SELECT id INTO relation FROM public.trainer_referrals WHERE invitee_id=NEW.trainer_id AND rewarded_at IS NULL;
 IF relation IS NOT NULL THEN
  INSERT INTO public.referral_client_events(referral_id,client_id) VALUES(relation,NEW.id) ON CONFLICT DO NOTHING;
  PERFORM coachflow_private.referral_award(relation);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER referral_client_created AFTER INSERT ON public.clients FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_observe_client();
CREATE FUNCTION coachflow_private.referral_observe_workout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE relation uuid; n timestamptz:=clock_timestamp();
BEGIN
 IF TG_OP='DELETE' THEN
  UPDATE public.referral_workout_events SET qualifying=false WHERE workout_id=OLD.id;
  RETURN OLD;
 END IF;
 IF auth.uid() IS DISTINCT FROM NEW.trainer_id THEN RETURN NEW; END IF;
 SELECT id INTO relation FROM public.trainer_referrals WHERE invitee_id=NEW.trainer_id AND rewarded_at IS NULL;
 IF relation IS NULL THEN RETURN NEW; END IF;
 IF NEW.status='completed' AND OLD.status<>'completed' AND EXISTS(
  SELECT 1 FROM public.workout_start_receipts s JOIN public.trainer_referrals r ON r.id=relation
  JOIN public.referral_client_events c ON c.referral_id=r.id AND c.client_id=s.client_id
  WHERE s.workout_id=NEW.id AND s.trainer_id=NEW.trainer_id AND s.client_id=NEW.client_id
  AND s.started_at>=r.bound_at AND s.finished_at IS NOT NULL) THEN
  INSERT INTO public.referral_workout_events(referral_id,workout_id,first_finished_at,completed_on,qualifying)
  VALUES(relation,NEW.id,n,(n AT TIME ZONE 'Europe/Moscow')::date,true)
  ON CONFLICT(workout_id) DO UPDATE SET qualifying=true WHERE referral_workout_events.referral_id=relation;
 ELSIF NEW.status<>'completed' THEN
  UPDATE public.referral_workout_events SET qualifying=false WHERE workout_id=NEW.id;
 END IF;
 PERFORM coachflow_private.referral_award(relation);
 RETURN NEW;
END $$;
CREATE TRIGGER referral_workout_completed AFTER UPDATE OR DELETE ON public.workouts FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_observe_workout();
CREATE FUNCTION public.get_my_referrals(p_after uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid(); result jsonb; cursor_at timestamptz; code text; n timestamptz:=clock_timestamp();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT c.code INTO STRICT code FROM public.trainer_referral_codes c WHERE trainer_id=trainer;
 IF p_after IS NOT NULL THEN
  SELECT bound_at INTO cursor_at FROM public.trainer_referrals WHERE id=p_after AND inviter_id=trainer;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid referral cursor' USING ERRCODE='42501'; END IF;
 END IF;
 WITH page AS (
  SELECT r.id,r.bound_at,r.rewarded_at FROM public.trainer_referrals r WHERE r.inviter_id=trainer
  AND (p_after IS NULL OR (r.bound_at,r.id)<(cursor_at,p_after)) ORDER BY r.bound_at DESC,r.id DESC LIMIT 50
 ), items AS (
  SELECT id,bound_at,jsonb_build_object('id',id,'registered_at',bound_at,'rewarded',rewarded_at IS NOT NULL,
   'progress',CASE WHEN rewarded_at IS NOT NULL THEN jsonb_build_object('clients',2,'workouts',5,'days',3) ELSE coachflow_private.referral_progress(id) END) item FROM page
 ) SELECT jsonb_build_object('items',COALESCE(jsonb_agg(item ORDER BY bound_at DESC,id DESC),'[]'),
  'next_cursor',CASE WHEN count(*)=50 THEN (array_agg(id ORDER BY bound_at,id))[1] END) INTO result FROM items;
 RETURN result||jsonb_build_object('code',code,'server_now',n,'invited',(SELECT count(*)::text FROM public.trainer_referrals WHERE inviter_id=trainer),
  'qualified',(SELECT count(*)::text FROM public.referral_reward_ledger WHERE trainer_id=trainer),
  'earned_days',(SELECT COALESCE(sum(days),0)::text FROM public.referral_reward_ledger WHERE trainer_id=trainer),
  'remaining_days',ceil(coachflow_private.referral_seconds(trainer,n)/86400)::text,
  'remaining_seconds',coachflow_private.referral_seconds(trainer,n)::text);
END $$;
REVOKE ALL ON FUNCTION public.validate_referral_code(text),public.get_my_referrals(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validate_referral_code(text) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_referrals(uuid) TO authenticated;
REVOKE ALL ON FUNCTION coachflow_private.referral_create_code(uuid),coachflow_private.referral_register(),
 coachflow_private.referral_progress(uuid),coachflow_private.referral_award(uuid),
 coachflow_private.referral_observe_client(),coachflow_private.referral_observe_workout() FROM PUBLIC,anon,authenticated;

INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES('20261024130000','referral_activity',ARRAY[$cf_m39_source_3$-- M39: registration-only referral attribution and transactionally earned rewards.
LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE public.trainer_referral_codes(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 code text NOT NULL UNIQUE CHECK(code ~ '^[A-F0-9]{12}$')
);
CREATE TABLE public.trainer_referrals(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 inviter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 invitee_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
 bound_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 rewarded_at timestamptz,
 CHECK(invitee_id IS NULL OR invitee_id<>inviter_id)
);
CREATE INDEX trainer_referrals_inviter_idx ON public.trainer_referrals(inviter_id,bound_at DESC,id DESC);
CREATE TABLE public.referral_client_events(
 referral_id uuid NOT NULL REFERENCES public.trainer_referrals(id) ON DELETE CASCADE,
 client_id uuid PRIMARY KEY,
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX referral_client_progress_idx ON public.referral_client_events(referral_id);
CREATE TABLE public.referral_workout_events(
 referral_id uuid NOT NULL REFERENCES public.trainer_referrals(id) ON DELETE CASCADE,
 workout_id uuid PRIMARY KEY,
 first_finished_at timestamptz NOT NULL,
 completed_on date NOT NULL,
 qualifying boolean NOT NULL
);
CREATE INDEX referral_workout_progress_idx ON public.referral_workout_events(referral_id,completed_on) WHERE qualifying;
CREATE TABLE public.referral_reward_ledger(
 operation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 referral_id uuid NOT NULL UNIQUE REFERENCES public.trainer_referrals(id) ON DELETE CASCADE,
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 days numeric NOT NULL CHECK(days=10),
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX referral_reward_trainer_idx ON public.referral_reward_ledger(trainer_id);
DO $$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['trainer_referral_codes','trainer_referrals','referral_client_events','referral_workout_events','referral_reward_ledger'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',name);
  EXECUTE format('GRANT ALL ON public.%I TO service_role',name);
 END LOOP;
END $$;
CREATE FUNCTION coachflow_private.referral_create_code(p_trainer uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result text;
BEGIN
 LOOP
  SELECT code INTO result FROM public.trainer_referral_codes WHERE trainer_id=p_trainer;
  IF FOUND THEN RETURN result; END IF;
  result:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  BEGIN
   INSERT INTO public.trainer_referral_codes(trainer_id,code) VALUES(p_trainer,result);
   RETURN result;
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
 END LOOP;
END $$;
-- Existing accounts receive only codes, not Trial or retroactive attribution.
DO $$ DECLARE trainer uuid; BEGIN
 FOR trainer IN SELECT id FROM auth.users LOOP PERFORM coachflow_private.referral_create_code(trainer); END LOOP;
END $$;
CREATE FUNCTION coachflow_private.referral_register() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE supplied text:=upper(btrim(COALESCE(NEW.raw_user_meta_data->>'referral_code',''))); inviter uuid;
BEGIN
 PERFORM coachflow_private.referral_create_code(NEW.id);
 IF supplied='' THEN RETURN NEW; END IF;
 SELECT trainer_id INTO inviter FROM public.trainer_referral_codes WHERE code=supplied;
 IF NOT FOUND OR inviter=NEW.id THEN RAISE EXCEPTION 'Invalid referral code' USING ERRCODE='23514'; END IF;
 INSERT INTO public.trainer_referrals(inviter_id,invitee_id) VALUES(inviter,NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER referral_on_auth_registration AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_register();
CREATE FUNCTION public.validate_referral_code(p_code text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT length(p_code)<=12 AND EXISTS(SELECT 1 FROM public.trainer_referral_codes WHERE code=upper(btrim(p_code)));
$$;
CREATE FUNCTION coachflow_private.referral_progress(p_id uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('clients',LEAST(2,(SELECT count(*) FROM public.referral_client_events WHERE referral_id=p_id)),
 'workouts',LEAST(5,count(*)),'days',LEAST(3,count(DISTINCT x.completed_on)))
 FROM public.referral_workout_events x JOIN public.trainer_referrals r ON r.id=x.referral_id
 JOIN public.workouts w ON w.id=x.workout_id AND w.trainer_id=r.invitee_id AND w.status='completed'
 WHERE x.referral_id=p_id AND x.qualifying;
$$;
CREATE FUNCTION coachflow_private.referral_award(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r public.trainer_referrals; e public.trainer_entitlements; progress jsonb; n timestamptz; operation uuid;
BEGIN
 SELECT * INTO r FROM public.trainer_referrals WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.rewarded_at IS NOT NULL OR r.invitee_id IS NULL THEN RETURN; END IF;
 progress:=coachflow_private.referral_progress(r.id);
 IF (progress->>'clients')::int<2 OR (progress->>'workouts')::int<5 OR (progress->>'days')::int<3 THEN RETURN; END IF;
 -- Lock order: invitee (existing M37 guard), relation, then older inviter and wallet.
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=r.inviter_id FOR UPDATE;
 n:=clock_timestamp();
 INSERT INTO public.referral_reward_ledger(referral_id,trainer_id,days,granted_at) VALUES(r.id,r.inviter_id,10,n)
 ON CONFLICT(referral_id) DO NOTHING RETURNING operation_id INTO operation;
 IF operation IS NULL THEN RETURN; END IF;
 INSERT INTO public.trainer_referral_wallets(trainer_id,accounted_at) VALUES(r.inviter_id,n) ON CONFLICT DO NOTHING;
 PERFORM coachflow_private.settle_referral_wallet(r.inviter_id,n,e);
 UPDATE public.trainer_referral_wallets SET remaining_seconds=remaining_seconds+864000 WHERE trainer_id=r.inviter_id;
 IF e.policy_version='legacy' THEN UPDATE public.trainer_entitlements SET policy_version='referral' WHERE trainer_id=r.inviter_id; END IF;
 UPDATE public.trainer_referrals SET rewarded_at=n WHERE id=r.id;
END $$;
CREATE FUNCTION coachflow_private.referral_observe_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE relation uuid;
BEGIN
 IF auth.uid() IS DISTINCT FROM NEW.trainer_id THEN RETURN NEW; END IF;
 SELECT id INTO relation FROM public.trainer_referrals WHERE invitee_id=NEW.trainer_id AND rewarded_at IS NULL;
 IF relation IS NOT NULL THEN
  INSERT INTO public.referral_client_events(referral_id,client_id) VALUES(relation,NEW.id) ON CONFLICT DO NOTHING;
  PERFORM coachflow_private.referral_award(relation);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER referral_client_created AFTER INSERT ON public.clients FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_observe_client();
CREATE FUNCTION coachflow_private.referral_observe_workout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE relation uuid; n timestamptz:=clock_timestamp();
BEGIN
 IF TG_OP='DELETE' THEN
  UPDATE public.referral_workout_events SET qualifying=false WHERE workout_id=OLD.id;
  RETURN OLD;
 END IF;
 IF auth.uid() IS DISTINCT FROM NEW.trainer_id THEN RETURN NEW; END IF;
 SELECT id INTO relation FROM public.trainer_referrals WHERE invitee_id=NEW.trainer_id AND rewarded_at IS NULL;
 IF relation IS NULL THEN RETURN NEW; END IF;
 IF NEW.status='completed' AND OLD.status<>'completed' AND EXISTS(
  SELECT 1 FROM public.workout_start_receipts s JOIN public.trainer_referrals r ON r.id=relation
  JOIN public.referral_client_events c ON c.referral_id=r.id AND c.client_id=s.client_id
  WHERE s.workout_id=NEW.id AND s.trainer_id=NEW.trainer_id AND s.client_id=NEW.client_id
  AND s.started_at>=r.bound_at AND s.finished_at IS NOT NULL) THEN
  INSERT INTO public.referral_workout_events(referral_id,workout_id,first_finished_at,completed_on,qualifying)
  VALUES(relation,NEW.id,n,(n AT TIME ZONE 'Europe/Moscow')::date,true)
  ON CONFLICT(workout_id) DO UPDATE SET qualifying=true WHERE referral_workout_events.referral_id=relation;
 ELSIF NEW.status<>'completed' THEN
  UPDATE public.referral_workout_events SET qualifying=false WHERE workout_id=NEW.id;
 END IF;
 PERFORM coachflow_private.referral_award(relation);
 RETURN NEW;
END $$;
CREATE TRIGGER referral_workout_completed AFTER UPDATE OR DELETE ON public.workouts FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_observe_workout();
CREATE FUNCTION public.get_my_referrals(p_after uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid(); result jsonb; cursor_at timestamptz; code text; n timestamptz:=clock_timestamp();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT c.code INTO STRICT code FROM public.trainer_referral_codes c WHERE trainer_id=trainer;
 IF p_after IS NOT NULL THEN
  SELECT bound_at INTO cursor_at FROM public.trainer_referrals WHERE id=p_after AND inviter_id=trainer;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid referral cursor' USING ERRCODE='42501'; END IF;
 END IF;
 WITH page AS (
  SELECT r.id,r.bound_at,r.rewarded_at FROM public.trainer_referrals r WHERE r.inviter_id=trainer
  AND (p_after IS NULL OR (r.bound_at,r.id)<(cursor_at,p_after)) ORDER BY r.bound_at DESC,r.id DESC LIMIT 50
 ), items AS (
  SELECT id,bound_at,jsonb_build_object('id',id,'registered_at',bound_at,'rewarded',rewarded_at IS NOT NULL,
   'progress',CASE WHEN rewarded_at IS NOT NULL THEN jsonb_build_object('clients',2,'workouts',5,'days',3) ELSE coachflow_private.referral_progress(id) END) item FROM page
 ) SELECT jsonb_build_object('items',COALESCE(jsonb_agg(item ORDER BY bound_at DESC,id DESC),'[]'),
  'next_cursor',CASE WHEN count(*)=50 THEN (array_agg(id ORDER BY bound_at,id))[1] END) INTO result FROM items;
 RETURN result||jsonb_build_object('code',code,'server_now',n,'invited',(SELECT count(*)::text FROM public.trainer_referrals WHERE inviter_id=trainer),
  'qualified',(SELECT count(*)::text FROM public.referral_reward_ledger WHERE trainer_id=trainer),
  'earned_days',(SELECT COALESCE(sum(days),0)::text FROM public.referral_reward_ledger WHERE trainer_id=trainer),
  'remaining_days',ceil(coachflow_private.referral_seconds(trainer,n)/86400)::text,
  'remaining_seconds',coachflow_private.referral_seconds(trainer,n)::text);
END $$;
REVOKE ALL ON FUNCTION public.validate_referral_code(text),public.get_my_referrals(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validate_referral_code(text) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_referrals(uuid) TO authenticated;
REVOKE ALL ON FUNCTION coachflow_private.referral_create_code(uuid),coachflow_private.referral_register(),
 coachflow_private.referral_progress(uuid),coachflow_private.referral_award(uuid),
 coachflow_private.referral_observe_client(),coachflow_private.referral_observe_workout() FROM PUBLIC,anon,authenticated;
$cf_m39_source_3$]);

-- Atomic replacement, preserving the existing all/remaining set semantics.
-- No table, entitlement, or historical data changes.
CREATE FUNCTION public.replace_workout_exercise_atomic(
  p_workout_exercise_id uuid,
  p_replacement_exercise_id uuid,
  p_expected_exercise_id uuid,
  p_remaining_only boolean,
  p_ordered_workout_exercise_ids uuid[],
  p_expected_set_ids uuid[],
  p_expected_completed_set_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $replace_exercise$
DECLARE
  trainer uuid := auth.uid();
  workout_id_value uuid;
  source public.workout_exercises%ROWTYPE;
  replacement_id uuid;
  source_type text;
  replacement_type text;
  actual_sets uuid[];
  actual_completed uuid[];
BEGIN
  IF trainer IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT x.workout_id INTO workout_id_value
  FROM public.workout_exercises x WHERE x.id = p_workout_exercise_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workout exercise was not found or is unavailable' USING ERRCODE = 'P0001';
  END IF;
  -- Same lock order as the existing grouped remaining-sets RPC.
  PERFORM 1 FROM public.workouts w WHERE w.id = workout_id_value AND w.trainer_id = trainer FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workout access expired or unavailable' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.workout_exercises x WHERE x.workout_id = workout_id_value ORDER BY x.id FOR UPDATE;
  PERFORM 1 FROM public.workout_exercise_sets s JOIN public.workout_exercises x ON x.id = s.workout_exercise_id
    WHERE x.workout_id = workout_id_value ORDER BY s.id FOR UPDATE OF s;
  SELECT * INTO source FROM public.workout_exercises WHERE id = p_workout_exercise_id;
  IF NOT FOUND OR source.exercise_id IS DISTINCT FROM p_expected_exercise_id THEN
    RAISE EXCEPTION 'Workout exercise changed while replacing sets' USING ERRCODE = '40001';
  END IF;
  SELECT coalesce(array_agg(s.id ORDER BY s.id), ARRAY[]::uuid[]),
    coalesce(array_agg(s.id ORDER BY s.id) FILTER (WHERE s.completed), ARRAY[]::uuid[])
  INTO actual_sets, actual_completed
  FROM public.workout_exercise_sets s WHERE s.workout_exercise_id = source.id;
  IF p_expected_set_ids IS NULL OR p_expected_completed_set_ids IS NULL OR
    actual_sets IS DISTINCT FROM ARRAY(SELECT unnest(p_expected_set_ids) ORDER BY 1) OR
    actual_completed IS DISTINCT FROM ARRAY(SELECT unnest(p_expected_completed_set_ids) ORDER BY 1) THEN
    RAISE EXCEPTION 'Workout sets changed while replacing exercise' USING ERRCODE = '40001';
  END IF;
  SELECT CASE WHEN e.equipment = 'Гантели' AND e.muscle_group NOT IN
    ('Ноги','Ягодичные','Приводящие','Икры','Бицепс бедра','Квадрицепс') AND e.variation_type = 'grip_width'
    THEN 'none' ELSE coalesce(e.variation_type, 'none') END INTO source_type
  FROM public.exercise_library e WHERE e.id = source.exercise_id;
  SELECT CASE WHEN e.equipment = 'Гантели' AND e.muscle_group NOT IN
    ('Ноги','Ягодичные','Приводящие','Икры','Бицепс бедра','Квадрицепс') AND e.variation_type = 'grip_width'
    THEN 'none' ELSE coalesce(e.variation_type, 'none') END INTO replacement_type
  FROM public.exercise_library e WHERE e.id = p_replacement_exercise_id AND
    ((e.trainer_id = trainer AND e.is_custom) OR (e.trainer_id IS NULL AND NOT e.is_custom));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Replacement exercise is unavailable' USING ERRCODE = '23514';
  END IF;
  IF p_remaining_only IS TRUE THEN
    replacement_id := public.replace_remaining_workout_sets_atomic(
      source.id, p_replacement_exercise_id, p_ordered_workout_exercise_ids);
  ELSIF p_remaining_only IS FALSE THEN
    UPDATE public.workout_exercises SET exercise_id = p_replacement_exercise_id,
      is_substitution = true, original_exercise_id = coalesce(source.original_exercise_id, source.exercise_id)
    WHERE id = source.id;
    replacement_id := source.id;
  ELSE
    RAISE EXCEPTION 'Replacement mode is required' USING ERRCODE = '22023';
  END IF;
  IF source_type IS DISTINCT FROM replacement_type THEN
    UPDATE public.workout_exercise_sets SET variation_value = NULL WHERE workout_exercise_id = replacement_id;
  END IF;
  RETURN replacement_id;
END
$replace_exercise$;
REVOKE ALL ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  TO authenticated;
COMMENT ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  IS 'RLS/entitlement guarded replacement; preserves set IDs and values; incompatible variations clear atomically.';

INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES('20261026120000','atomic_exercise_replacement',ARRAY[$cf_m40_source$-- Atomic replacement, preserving the existing all/remaining set semantics.
-- No table, entitlement, or historical data changes.
CREATE FUNCTION public.replace_workout_exercise_atomic(
  p_workout_exercise_id uuid,
  p_replacement_exercise_id uuid,
  p_expected_exercise_id uuid,
  p_remaining_only boolean,
  p_ordered_workout_exercise_ids uuid[],
  p_expected_set_ids uuid[],
  p_expected_completed_set_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $replace_exercise$
DECLARE
  trainer uuid := auth.uid();
  workout_id_value uuid;
  source public.workout_exercises%ROWTYPE;
  replacement_id uuid;
  source_type text;
  replacement_type text;
  actual_sets uuid[];
  actual_completed uuid[];
BEGIN
  IF trainer IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT x.workout_id INTO workout_id_value
  FROM public.workout_exercises x WHERE x.id = p_workout_exercise_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workout exercise was not found or is unavailable' USING ERRCODE = 'P0001';
  END IF;
  -- Same lock order as the existing grouped remaining-sets RPC.
  PERFORM 1 FROM public.workouts w WHERE w.id = workout_id_value AND w.trainer_id = trainer FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workout access expired or unavailable' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.workout_exercises x WHERE x.workout_id = workout_id_value ORDER BY x.id FOR UPDATE;
  PERFORM 1 FROM public.workout_exercise_sets s JOIN public.workout_exercises x ON x.id = s.workout_exercise_id
    WHERE x.workout_id = workout_id_value ORDER BY s.id FOR UPDATE OF s;
  SELECT * INTO source FROM public.workout_exercises WHERE id = p_workout_exercise_id;
  IF NOT FOUND OR source.exercise_id IS DISTINCT FROM p_expected_exercise_id THEN
    RAISE EXCEPTION 'Workout exercise changed while replacing sets' USING ERRCODE = '40001';
  END IF;
  SELECT coalesce(array_agg(s.id ORDER BY s.id), ARRAY[]::uuid[]),
    coalesce(array_agg(s.id ORDER BY s.id) FILTER (WHERE s.completed), ARRAY[]::uuid[])
  INTO actual_sets, actual_completed
  FROM public.workout_exercise_sets s WHERE s.workout_exercise_id = source.id;
  IF p_expected_set_ids IS NULL OR p_expected_completed_set_ids IS NULL OR
    actual_sets IS DISTINCT FROM ARRAY(SELECT unnest(p_expected_set_ids) ORDER BY 1) OR
    actual_completed IS DISTINCT FROM ARRAY(SELECT unnest(p_expected_completed_set_ids) ORDER BY 1) THEN
    RAISE EXCEPTION 'Workout sets changed while replacing exercise' USING ERRCODE = '40001';
  END IF;
  SELECT CASE WHEN e.equipment = 'Гантели' AND e.muscle_group NOT IN
    ('Ноги','Ягодичные','Приводящие','Икры','Бицепс бедра','Квадрицепс') AND e.variation_type = 'grip_width'
    THEN 'none' ELSE coalesce(e.variation_type, 'none') END INTO source_type
  FROM public.exercise_library e WHERE e.id = source.exercise_id;
  SELECT CASE WHEN e.equipment = 'Гантели' AND e.muscle_group NOT IN
    ('Ноги','Ягодичные','Приводящие','Икры','Бицепс бедра','Квадрицепс') AND e.variation_type = 'grip_width'
    THEN 'none' ELSE coalesce(e.variation_type, 'none') END INTO replacement_type
  FROM public.exercise_library e WHERE e.id = p_replacement_exercise_id AND
    ((e.trainer_id = trainer AND e.is_custom) OR (e.trainer_id IS NULL AND NOT e.is_custom));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Replacement exercise is unavailable' USING ERRCODE = '23514';
  END IF;
  IF p_remaining_only IS TRUE THEN
    replacement_id := public.replace_remaining_workout_sets_atomic(
      source.id, p_replacement_exercise_id, p_ordered_workout_exercise_ids);
  ELSIF p_remaining_only IS FALSE THEN
    UPDATE public.workout_exercises SET exercise_id = p_replacement_exercise_id,
      is_substitution = true, original_exercise_id = coalesce(source.original_exercise_id, source.exercise_id)
    WHERE id = source.id;
    replacement_id := source.id;
  ELSE
    RAISE EXCEPTION 'Replacement mode is required' USING ERRCODE = '22023';
  END IF;
  IF source_type IS DISTINCT FROM replacement_type THEN
    UPDATE public.workout_exercise_sets SET variation_value = NULL WHERE workout_exercise_id = replacement_id;
  END IF;
  RETURN replacement_id;
END
$replace_exercise$;
REVOKE ALL ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  TO authenticated;
COMMENT ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  IS 'RLS/entitlement guarded replacement; preserves set IDs and values; incompatible variations clear atomically.';
$cf_m40_source$]);

-- M41: deterministic editor conflicts must not request transaction retries.
-- Preserve runtime wrappers, signatures, metadata, ACL and RLS. PostgreSQL's
-- genuine serialization failures and their handlers are deliberately untouched.
DO $m41$
DECLARE
  f record;
  original_body text;
  updated_body text;
  definition text;
  before_metadata jsonb;
  after_metadata jsonb;
  match text[];
  message text;
  found_count integer;
  explicit_count integer;
  changed_functions integer := 0;
  changed_conflicts integer := 0;
  allowed_names constant text[] := ARRAY[
    'save_workout_plan_atomic','save_workout_plan_atomic_m32_base','save_workout_plan_atomic_m37_base',
    'reschedule_workout_atomic','reschedule_workout_atomic_m32_base','reschedule_workout_atomic_m37_base',
    'replace_remaining_workout_sets_atomic','replace_remaining_workout_sets_atomic_m32_base','replace_remaining_workout_sets_atomic_m37_base',
    'replace_workout_exercise_atomic'
  ];
  allowed_messages constant text[] := ARRAY[
    'Workout changed since it was loaded',
    'Workout exercise list changed since it was loaded',
    'Workout changed while rescheduling',
    'Workout exercise changed while replacing sets',
    'Workout exercise order changed since it was loaded',
    'Workout save target changed while moving exercise groups',
    'Workout merge target changed while moving exercise groups',
    'Workout sets changed while replacing exercise'
  ];
BEGIN
  IF to_regprocedure('public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])') IS NULL THEN
    RAISE EXCEPTION 'M41 requires M40; stop without replaying history';
  END IF;
  FOR f IN
    SELECT p.oid, p.proname, p.prosrc, pg_get_functiondef(p.oid) definition,
           to_jsonb(p)-'prosrc' metadata
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prokind='f' AND p.proname=ANY(allowed_names)
      AND p.prosrc ~* $code$ERRCODE\s*=\s*'40001'$code$
    ORDER BY p.proname, p.oid
  LOOP
    original_body := f.prosrc;
    updated_body := original_body;
    before_metadata := f.metadata;
    found_count := 0;
    SELECT count(*) INTO explicit_count FROM regexp_matches(original_body,
      $code$ERRCODE\s*=\s*'40001'$code$, 'gi');
    FOR match IN SELECT regexp_matches(original_body,
      $raise$(RAISE\s+EXCEPTION\s+(?:USING\s+ERRCODE\s*=\s*'40001'\s*,\s*MESSAGE\s*=\s*'([^']+)'|'([^']+)'\s+USING\s+ERRCODE\s*=\s*'40001'))$raise$, 'gi')
    LOOP
      message := coalesce(match[2],match[3]);
      IF NOT message=ANY(allowed_messages) THEN
        RAISE EXCEPTION 'Unreviewed conflict in %: %', f.proname, message;
      END IF;
      -- Replace only this exact reviewed RAISE, never an EXCEPTION handler,
      -- engine error, generic SQLSTATE or arbitrary literal elsewhere.
      updated_body := replace(updated_body,match[1],replace(match[1],'''40001''','''PT409'''));
      found_count := found_count+1;
    END LOOP;
    IF found_count<>explicit_count OR found_count=0 OR updated_body=original_body THEN
      RAISE EXCEPTION 'Unrecognised conflict syntax in %, refusing partial patch',f.proname;
    END IF;
    definition := replace(f.definition,original_body,updated_body);
    EXECUTE definition;
    SELECT to_jsonb(p)-'prosrc' INTO after_metadata FROM pg_proc p WHERE p.oid=f.oid;
    IF before_metadata IS DISTINCT FROM after_metadata THEN
      RAISE EXCEPTION 'Function metadata changed in %, aborting migration',f.proname;
    END IF;
    changed_functions := changed_functions+1;
    changed_conflicts := changed_conflicts+found_count;
  END LOOP;
  IF changed_functions<>6 OR changed_conflicts<>9 THEN
    RAISE EXCEPTION 'Unexpected editor conflict inventory: functions %, conflicts %; expected6/9',changed_functions,changed_conflicts;
  END IF;
END
$m41$;

INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES('20261028130000','editor_conflict_http409',ARRAY[$cf_m41_source$-- M41: deterministic editor conflicts must not request transaction retries.
-- Preserve runtime wrappers, signatures, metadata, ACL and RLS. PostgreSQL's
-- genuine serialization failures and their handlers are deliberately untouched.
DO $m41$
DECLARE
  f record;
  original_body text;
  updated_body text;
  definition text;
  before_metadata jsonb;
  after_metadata jsonb;
  match text[];
  message text;
  found_count integer;
  explicit_count integer;
  changed_functions integer := 0;
  changed_conflicts integer := 0;
  allowed_names constant text[] := ARRAY[
    'save_workout_plan_atomic','save_workout_plan_atomic_m32_base','save_workout_plan_atomic_m37_base',
    'reschedule_workout_atomic','reschedule_workout_atomic_m32_base','reschedule_workout_atomic_m37_base',
    'replace_remaining_workout_sets_atomic','replace_remaining_workout_sets_atomic_m32_base','replace_remaining_workout_sets_atomic_m37_base',
    'replace_workout_exercise_atomic'
  ];
  allowed_messages constant text[] := ARRAY[
    'Workout changed since it was loaded',
    'Workout exercise list changed since it was loaded',
    'Workout changed while rescheduling',
    'Workout exercise changed while replacing sets',
    'Workout exercise order changed since it was loaded',
    'Workout save target changed while moving exercise groups',
    'Workout merge target changed while moving exercise groups',
    'Workout sets changed while replacing exercise'
  ];
BEGIN
  IF to_regprocedure('public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])') IS NULL THEN
    RAISE EXCEPTION 'M41 requires M40; stop without replaying history';
  END IF;
  FOR f IN
    SELECT p.oid, p.proname, p.prosrc, pg_get_functiondef(p.oid) definition,
           to_jsonb(p)-'prosrc' metadata
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prokind='f' AND p.proname=ANY(allowed_names)
      AND p.prosrc ~* $code$ERRCODE\s*=\s*'40001'$code$
    ORDER BY p.proname, p.oid
  LOOP
    original_body := f.prosrc;
    updated_body := original_body;
    before_metadata := f.metadata;
    found_count := 0;
    SELECT count(*) INTO explicit_count FROM regexp_matches(original_body,
      $code$ERRCODE\s*=\s*'40001'$code$, 'gi');
    FOR match IN SELECT regexp_matches(original_body,
      $raise$(RAISE\s+EXCEPTION\s+(?:USING\s+ERRCODE\s*=\s*'40001'\s*,\s*MESSAGE\s*=\s*'([^']+)'|'([^']+)'\s+USING\s+ERRCODE\s*=\s*'40001'))$raise$, 'gi')
    LOOP
      message := coalesce(match[2],match[3]);
      IF NOT message=ANY(allowed_messages) THEN
        RAISE EXCEPTION 'Unreviewed conflict in %: %', f.proname, message;
      END IF;
      -- Replace only this exact reviewed RAISE, never an EXCEPTION handler,
      -- engine error, generic SQLSTATE or arbitrary literal elsewhere.
      updated_body := replace(updated_body,match[1],replace(match[1],'''40001''','''PT409'''));
      found_count := found_count+1;
    END LOOP;
    IF found_count<>explicit_count OR found_count=0 OR updated_body=original_body THEN
      RAISE EXCEPTION 'Unrecognised conflict syntax in %, refusing partial patch',f.proname;
    END IF;
    definition := replace(f.definition,original_body,updated_body);
    EXECUTE definition;
    SELECT to_jsonb(p)-'prosrc' INTO after_metadata FROM pg_proc p WHERE p.oid=f.oid;
    IF before_metadata IS DISTINCT FROM after_metadata THEN
      RAISE EXCEPTION 'Function metadata changed in %, aborting migration',f.proname;
    END IF;
    changed_functions := changed_functions+1;
    changed_conflicts := changed_conflicts+found_count;
  END LOOP;
  IF changed_functions<>6 OR changed_conflicts<>9 THEN
    RAISE EXCEPTION 'Unexpected editor conflict inventory: functions %, conflicts %; expected6/9',changed_functions,changed_conflicts;
  END IF;
END
$m41$;
$cf_m41_source$]);
NOTIFY pgrst,'reload schema';
COMMIT;
