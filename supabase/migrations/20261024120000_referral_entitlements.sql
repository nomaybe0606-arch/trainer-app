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
