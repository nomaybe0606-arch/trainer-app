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
