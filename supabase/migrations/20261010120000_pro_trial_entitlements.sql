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
