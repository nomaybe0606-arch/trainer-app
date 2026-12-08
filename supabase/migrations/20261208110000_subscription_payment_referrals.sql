-- M47. Commercial policy and payment-qualified referrals. Real payments stay off.
-- No existing entitlement, referral award or activity history is reset.
CREATE SCHEMA coachmode_billing;
REVOKE ALL ON SCHEMA coachmode_billing FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA coachmode_billing TO service_role;
CREATE TABLE coachmode_billing.policy(
 id boolean PRIMARY KEY DEFAULT true CHECK(id), version text NOT NULL,
 currency text NOT NULL CHECK(currency='RUB'), monthly_kopecks int NOT NULL CHECK(monthly_kopecks>0),
 first_monthly_kopecks int NOT NULL CHECK(first_monthly_kopecks>0 AND first_monthly_kopecks<=monthly_kopecks),
 semiannual_kopecks int NOT NULL CHECK(semiannual_kopecks>0),
 monthly_discount_percent int NOT NULL, semiannual_discount_percent int NOT NULL,
 referral_days int NOT NULL CHECK(referral_days=10), payments_enabled boolean NOT NULL DEFAULT false CHECK(NOT payments_enabled)
);
-- Canonical seed: src/lib/subscription-policy.json; checked by billing.test.mjs.
INSERT INTO coachmode_billing.policy VALUES(true,'2026-12-08','RUB',19900,13900,59700,30,50,10,false);
CREATE TABLE coachmode_billing.orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 request_id uuid NOT NULL, period text NOT NULL CHECK(period IN('monthly','semiannual')),
 months int NOT NULL CHECK(months IN(1,6)), amount_kopecks int NOT NULL CHECK(amount_kopecks>0),
 baseline_kopecks int NOT NULL CHECK(baseline_kopecks>=amount_kopecks), discount_percent int NOT NULL,
 currency text NOT NULL CHECK(currency='RUB'), policy_version text NOT NULL, welcome boolean NOT NULL,
 status text NOT NULL DEFAULT 'creating' CHECK(status IN('creating','pending','uncertain','succeeded','canceled')),
 provider_payment_id text UNIQUE, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 paid_at timestamptz, access_until timestamptz, UNIQUE(trainer_id,request_id)
);
CREATE UNIQUE INDEX one_open_purchase ON coachmode_billing.orders(trainer_id) WHERE status IN('creating','pending','uncertain');
CREATE TABLE coachmode_billing.purchase_history(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 first_paid_at timestamptz NOT NULL, first_order_id uuid REFERENCES coachmode_billing.orders(id) ON DELETE SET NULL,
 origin text NOT NULL CHECK(origin IN('verified_payment','legacy_billing'))
);
-- Do not infer a new buyer from missing provider history when legacy billing says otherwise.
INSERT INTO coachmode_billing.purchase_history(trainer_id,first_paid_at,origin)
 SELECT trainer_id,COALESCE(pro_valid_from,clock_timestamp()),'legacy_billing'
 FROM public.trainer_entitlements WHERE pro_source='billing';
CREATE TABLE coachmode_billing.refunds(
 provider_refund_id text PRIMARY KEY, order_id uuid NOT NULL REFERENCES coachmode_billing.orders(id) ON DELETE CASCADE,
 amount_kopecks int NOT NULL CHECK(amount_kopecks>0), status text NOT NULL CHECK(status IN('pending','succeeded','canceled')),
 entitlement_review_required boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE coachmode_billing.renewals(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false CHECK(NOT enabled), consent_at timestamptz, terms_version text
);
DO $$DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['policy','orders','purchase_history','refunds','renewals'] LOOP
  EXECUTE format('ALTER TABLE coachmode_billing.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON coachmode_billing.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('GRANT ALL ON coachmode_billing.%I TO service_role',t);
 END LOOP;
END$$;
ALTER TABLE public.referral_reward_ledger
 ADD COLUMN payment_order_id uuid UNIQUE REFERENCES coachmode_billing.orders(id) ON DELETE SET NULL,
 ADD COLUMN reversed_at timestamptz,
 ADD COLUMN reversed_seconds numeric NOT NULL DEFAULT 0 CHECK(reversed_seconds BETWEEN 0 AND 864000);

-- Disable activity awards; retain events and all previously granted bonus time.
DROP TRIGGER referral_client_created ON public.clients;
DROP TRIGGER referral_workout_completed ON public.workouts;
CREATE OR REPLACE FUNCTION coachflow_private.referral_award(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$BEGIN
 -- Historical callers cannot grant new activity-based rewards after M47.
 RETURN;
END$$;

CREATE FUNCTION public.get_my_billing_quote() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE p coachmode_billing.policy; eligible boolean; monthly int;BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT p FROM coachmode_billing.policy WHERE id;
 eligible:=NOT EXISTS(SELECT 1 FROM coachmode_billing.purchase_history WHERE trainer_id=auth.uid());
 monthly:=CASE WHEN eligible THEN p.first_monthly_kopecks ELSE p.monthly_kopecks END;
 RETURN jsonb_build_object('policy_version',p.version,'currency',p.currency,'welcome_eligible',eligible,'payments_enabled',p.payments_enabled,
 'paid_active',EXISTS(SELECT 1 FROM public.trainer_entitlements WHERE trainer_id=auth.uid() AND pro_source='billing' AND pro_valid_from<=clock_timestamp() AND pro_valid_until>clock_timestamp()),
 'paid_access_until',(SELECT pro_valid_until FROM public.trainer_entitlements WHERE trainer_id=auth.uid() AND pro_source='billing'),
 'monthly_kopecks',monthly,'semiannual_kopecks',p.semiannual_kopecks,
 'offers',jsonb_build_object(
 'monthly',jsonb_build_object('amount_kopecks',monthly,'baseline_kopecks',p.monthly_kopecks,'savings_kopecks',p.monthly_kopecks-monthly,'discount_percent',CASE WHEN eligible THEN p.monthly_discount_percent ELSE 0 END,'months',1),
 'semiannual',jsonb_build_object('amount_kopecks',p.semiannual_kopecks,'baseline_kopecks',p.monthly_kopecks*6,'savings_kopecks',p.monthly_kopecks*6-p.semiannual_kopecks,'discount_percent',p.semiannual_discount_percent,'months',6)));
END$$;
REVOKE ALL ON FUNCTION public.get_my_billing_quote() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_billing_quote() TO authenticated;

CREATE FUNCTION coachmode_billing.reserve_order(p_trainer uuid,p_request uuid,p_period text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o coachmode_billing.orders;e public.trainer_entitlements;p coachmode_billing.policy;eligible boolean;BEGIN
 IF p_period IS NULL OR p_period NOT IN('monthly','semiannual') OR p_request IS NULL THEN RAISE EXCEPTION 'Invalid purchase' USING ERRCODE='23514';END IF;
 SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=p_trainer FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown trainer' USING ERRCODE='42501';END IF;
 SELECT * INTO o FROM coachmode_billing.orders WHERE trainer_id=p_trainer AND request_id=p_request;
 IF FOUND THEN
  IF o.period<>p_period THEN RAISE EXCEPTION 'Idempotency payload mismatch' USING ERRCODE='23514';END IF;
  RETURN to_jsonb(o);
 END IF;
 IF e.pro_source IS NOT NULL AND e.pro_valid_until IS NULL THEN RAISE EXCEPTION 'Unlimited entitlement requires manual reconciliation' USING ERRCODE='PT409';END IF;
 IF EXISTS(SELECT 1 FROM coachmode_billing.orders WHERE trainer_id=p_trainer AND status IN('creating','pending','uncertain')) THEN
  RAISE EXCEPTION 'Purchase already in progress; reconcile provider state' USING ERRCODE='PT409';END IF;
 SELECT * INTO STRICT p FROM coachmode_billing.policy WHERE id;
 eligible:=NOT EXISTS(SELECT 1 FROM coachmode_billing.purchase_history WHERE trainer_id=p_trainer);
 INSERT INTO coachmode_billing.orders(trainer_id,request_id,period,months,amount_kopecks,baseline_kopecks,discount_percent,currency,policy_version,welcome)
 VALUES(p_trainer,p_request,p_period,CASE WHEN p_period='monthly' THEN 1 ELSE 6 END,
 CASE WHEN p_period='monthly' THEN CASE WHEN eligible THEN p.first_monthly_kopecks ELSE p.monthly_kopecks END ELSE p.semiannual_kopecks END,
 p.monthly_kopecks*CASE WHEN p_period='monthly' THEN 1 ELSE 6 END,
 CASE WHEN p_period='semiannual' THEN p.semiannual_discount_percent WHEN eligible THEN p.monthly_discount_percent ELSE 0 END,
 p.currency,p.version,eligible AND p_period='monthly') RETURNING * INTO o;
 RETURN to_jsonb(o);
END$$;
CREATE FUNCTION coachmode_billing.immutable_order_terms() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$BEGIN
 IF (NEW.id,NEW.created_at,NEW.trainer_id,NEW.request_id,NEW.period,NEW.months,NEW.amount_kopecks,NEW.baseline_kopecks,NEW.discount_percent,NEW.currency,NEW.policy_version,NEW.welcome)
 IS DISTINCT FROM (OLD.id,OLD.created_at,OLD.trainer_id,OLD.request_id,OLD.period,OLD.months,OLD.amount_kopecks,OLD.baseline_kopecks,OLD.discount_percent,OLD.currency,OLD.policy_version,OLD.welcome)
 OR (OLD.provider_payment_id IS NOT NULL AND NEW.provider_payment_id IS DISTINCT FROM OLD.provider_payment_id)
 OR (OLD.status='succeeded' AND (NEW.status,NEW.paid_at,NEW.access_until) IS DISTINCT FROM (OLD.status,OLD.paid_at,OLD.access_until)) THEN
  RAISE EXCEPTION 'Purchased terms are immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END$$;
CREATE TRIGGER billing_order_terms BEFORE UPDATE ON coachmode_billing.orders FOR EACH ROW EXECUTE FUNCTION coachmode_billing.immutable_order_terms();

CREATE FUNCTION coachmode_billing.award_paid_referral(p_order uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o coachmode_billing.orders;r public.trainer_referrals;e public.trainer_entitlements;operation uuid;n timestamptz:=clock_timestamp();BEGIN
 SELECT * INTO STRICT o FROM coachmode_billing.orders WHERE id=p_order;
 IF o.status<>'succeeded' THEN RETURN;END IF;
 SELECT * INTO r FROM public.trainer_referrals WHERE invitee_id=o.trainer_id FOR UPDATE;
 IF NOT FOUND OR r.rewarded_at IS NOT NULL OR r.inviter_id=o.trainer_id THEN RETURN;END IF;
 -- Only the actual first purchase qualifies; canceled/pending orders never enter history.
 IF NOT EXISTS(SELECT 1 FROM coachmode_billing.purchase_history WHERE trainer_id=o.trainer_id AND first_order_id=o.id) THEN RETURN;END IF;
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=r.inviter_id FOR UPDATE;
 n:=clock_timestamp();
 INSERT INTO public.referral_reward_ledger(referral_id,trainer_id,days,granted_at,payment_order_id)
 VALUES(r.id,r.inviter_id,10,n,o.id) ON CONFLICT(referral_id) DO NOTHING RETURNING operation_id INTO operation;
 IF operation IS NULL THEN RETURN;END IF;
 INSERT INTO public.trainer_referral_wallets(trainer_id,accounted_at) VALUES(r.inviter_id,n) ON CONFLICT DO NOTHING;
 PERFORM coachflow_private.settle_referral_wallet(r.inviter_id,n,e);
 UPDATE public.trainer_referral_wallets SET remaining_seconds=remaining_seconds+864000 WHERE trainer_id=r.inviter_id;
 UPDATE public.trainer_referrals SET rewarded_at=n WHERE id=r.id;
END$$;
CREATE FUNCTION coachmode_billing.apply_verified_payment(p_order uuid,p_payment text,p_status text,p_amount integer,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o coachmode_billing.orders;owner_id uuid;e public.trainer_entitlements;starts timestamptz;ends timestamptz;n timestamptz:=clock_timestamp();BEGIN
 SELECT trainer_id INTO owner_id FROM coachmode_billing.orders WHERE id=p_order;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Unknown order' USING ERRCODE='23514';END IF;
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=owner_id FOR UPDATE;
 SELECT * INTO STRICT o FROM coachmode_billing.orders WHERE id=p_order FOR UPDATE;
 n:=clock_timestamp();
 IF p_payment IS NULL OR length(p_payment)<1 OR p_amount IS DISTINCT FROM o.amount_kopecks OR p_currency IS DISTINCT FROM o.currency
 OR p_status IS NULL OR p_status NOT IN('pending','succeeded','canceled')
 OR (o.provider_payment_id IS NOT NULL AND o.provider_payment_id<>p_payment) THEN
  RAISE EXCEPTION 'Payment verification mismatch' USING ERRCODE='23514';END IF;
 IF o.status='succeeded' THEN RETURN to_jsonb(o);END IF;
 IF o.status='canceled' AND p_status<>'canceled' THEN RAISE EXCEPTION 'Terminal state conflict' USING ERRCODE='PT409';END IF;
 IF p_status='succeeded' THEN
  IF e.pro_source IS NOT NULL AND e.pro_valid_until IS NULL THEN RAISE EXCEPTION 'Unlimited entitlement requires manual reconciliation' USING ERRCODE='PT409';END IF;
  starts:=GREATEST(n,COALESCE(e.pro_valid_until,n),COALESCE(e.trial_ends_at,n));
  ends:=((starts AT TIME ZONE 'Europe/Moscow')+make_interval(months=>o.months)) AT TIME ZONE 'Europe/Moscow';
  UPDATE public.trainer_entitlements SET pro_source='billing',pro_valid_from=n,pro_valid_until=ends WHERE trainer_id=owner_id;
  UPDATE coachmode_billing.orders SET status=p_status,provider_payment_id=p_payment,paid_at=n,access_until=ends WHERE id=p_order RETURNING * INTO o;
  INSERT INTO coachmode_billing.purchase_history(trainer_id,first_paid_at,first_order_id,origin) VALUES(owner_id,n,o.id,'verified_payment') ON CONFLICT DO NOTHING;
  PERFORM coachmode_billing.award_paid_referral(o.id);
 ELSE
  UPDATE coachmode_billing.orders SET status=p_status,provider_payment_id=p_payment WHERE id=p_order RETURNING * INTO o;
 END IF;
 RETURN to_jsonb(o);
END$$;

-- Refund verification is service-only and follows a provider GET, not a notification body.
-- Revoke only unspent referral seconds, never paid/Trial coverage. Already consumed
-- bonus is recorded for review, not recovered by shortening another paid period.
CREATE FUNCTION coachmode_billing.apply_verified_refund(p_order uuid,p_refund text,p_payment text,p_status text,p_amount int,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o coachmode_billing.orders;f coachmode_billing.refunds;l public.referral_reward_ledger;
 e public.trainer_entitlements;removed numeric;later_credits numeric;n timestamptz:=clock_timestamp();owner_id uuid;BEGIN
 SELECT trainer_id INTO owner_id FROM coachmode_billing.orders WHERE id=p_order;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Unknown order' USING ERRCODE='23514';END IF;
 PERFORM 1 FROM public.trainer_entitlements WHERE trainer_id=owner_id FOR UPDATE;
 SELECT * INTO STRICT o FROM coachmode_billing.orders WHERE id=p_order FOR UPDATE;
 IF o.status='canceled' OR p_payment IS DISTINCT FROM o.provider_payment_id OR p_refund IS NULL OR length(p_refund)<1
 OR p_status IS NULL OR p_status NOT IN('pending','succeeded','canceled') OR p_amount IS NULL OR p_amount<=0
 OR p_amount>o.amount_kopecks OR p_currency IS DISTINCT FROM o.currency THEN RAISE EXCEPTION 'Refund verification mismatch' USING ERRCODE='23514';END IF;
 -- The backend verified both provider objects. If refund delivery beats the
 -- payment notification, atomically reconcile that confirmed parent first.
 IF o.status<>'succeeded' THEN
  PERFORM coachmode_billing.apply_verified_payment(o.id,p_payment,'succeeded',o.amount_kopecks,o.currency);
  SELECT * INTO STRICT o FROM coachmode_billing.orders WHERE id=p_order;
 END IF;
 SELECT * INTO f FROM coachmode_billing.refunds WHERE provider_refund_id=p_refund FOR UPDATE;
 IF FOUND AND (f.order_id,f.amount_kopecks) IS DISTINCT FROM (p_order,p_amount) THEN RAISE EXCEPTION 'Refund idempotency mismatch' USING ERRCODE='23514';END IF;
 IF f.status='succeeded' THEN RETURN to_jsonb(f);END IF;
 IF f.status='canceled' AND p_status<>'canceled' THEN RAISE EXCEPTION 'Terminal refund conflict' USING ERRCODE='PT409';END IF;
 IF p_status='succeeded' AND p_amount+(SELECT COALESCE(sum(amount_kopecks),0) FROM coachmode_billing.refunds WHERE order_id=p_order AND status='succeeded' AND provider_refund_id<>p_refund)>o.amount_kopecks THEN
  RAISE EXCEPTION 'Refund total exceeds purchase' USING ERRCODE='23514';END IF;
 INSERT INTO coachmode_billing.refunds(provider_refund_id,order_id,amount_kopecks,status) VALUES(p_refund,p_order,p_amount,p_status)
 ON CONFLICT(provider_refund_id) DO UPDATE SET status=EXCLUDED.status RETURNING * INTO f;
 IF p_status='succeeded' THEN
  SELECT * INTO l FROM public.referral_reward_ledger WHERE payment_order_id=p_order FOR UPDATE;
  IF FOUND AND l.reversed_at IS NULL THEN
   SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=l.trainer_id FOR UPDATE;
   n:=clock_timestamp();
   PERFORM coachflow_private.settle_referral_wallet(l.trainer_id,n,e);
   -- Existing wallet spends oldest bonus first. Do not recover a consumed award
   -- from newer grants: exclude all later credits before attributing this balance.
   SELECT COALESCE(sum(days*86400-reversed_seconds),0) INTO later_credits FROM public.referral_reward_ledger
    WHERE trainer_id=l.trainer_id AND (granted_at,operation_id)>(l.granted_at,l.operation_id);
   SELECT LEAST(864000,GREATEST(0,remaining_seconds-later_credits)) INTO removed FROM public.trainer_referral_wallets WHERE trainer_id=l.trainer_id FOR UPDATE;
   UPDATE public.trainer_referral_wallets SET remaining_seconds=remaining_seconds-COALESCE(removed,0) WHERE trainer_id=l.trainer_id;
   UPDATE public.referral_reward_ledger SET reversed_at=n,reversed_seconds=COALESCE(removed,0) WHERE operation_id=l.operation_id;
  END IF;
 END IF;
 RETURN to_jsonb(f);
END$$;

CREATE OR REPLACE FUNCTION public.get_my_referrals(p_after uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();result jsonb;cursor_at timestamptz;code text;n timestamptz:=clock_timestamp();BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 SELECT c.code INTO STRICT code FROM public.trainer_referral_codes c WHERE trainer_id=trainer;
 IF p_after IS NOT NULL THEN
  SELECT bound_at INTO cursor_at FROM public.trainer_referrals WHERE id=p_after AND inviter_id=trainer;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid referral cursor' USING ERRCODE='42501';END IF;
 END IF;
 WITH page AS (
  SELECT r.id,r.bound_at,r.rewarded_at,l.reversed_at FROM public.trainer_referrals r
  LEFT JOIN public.referral_reward_ledger l ON l.referral_id=r.id
  WHERE r.inviter_id=trainer AND (p_after IS NULL OR (r.bound_at,r.id)<(cursor_at,p_after))
  ORDER BY r.bound_at DESC,r.id DESC LIMIT 50
 ),items AS (
  SELECT id,bound_at,jsonb_build_object('id',id,'registered_at',bound_at,'rewarded',rewarded_at IS NOT NULL,
  'reversed',reversed_at IS NOT NULL,'stage',CASE WHEN reversed_at IS NOT NULL THEN 'refunded' WHEN rewarded_at IS NOT NULL THEN 'rewarded' ELSE 'awaiting_payment' END) item FROM page
 ) SELECT jsonb_build_object('items',COALESCE(jsonb_agg(item ORDER BY bound_at DESC,id DESC),'[]'),
 'next_cursor',CASE WHEN count(*)=50 THEN (array_agg(id ORDER BY bound_at,id))[1] END) INTO result FROM items;
 RETURN result||jsonb_build_object('code',code,'server_now',n,'invited',(SELECT count(*)::text FROM public.trainer_referrals WHERE inviter_id=trainer),
 'qualified',(SELECT count(*)::text FROM public.referral_reward_ledger WHERE trainer_id=trainer),
 'earned_days',(SELECT COALESCE(sum(days),0)::text FROM public.referral_reward_ledger WHERE trainer_id=trainer),
 'remaining_days',ceil(coachflow_private.referral_seconds(trainer,n)/86400)::text,
 'remaining_seconds',coachflow_private.referral_seconds(trainer,n)::text);
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA coachmode_billing FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA coachmode_billing TO service_role;
-- Service-only PostgREST entry points for the existing backend. No browser grants.
CREATE FUNCTION public.billing_reserve_order(p_trainer uuid,p_request uuid,p_period text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT coachmode_billing.reserve_order(p_trainer,p_request,p_period)$$;
CREATE FUNCTION public.billing_apply_verified_payment(p_order uuid,p_payment text,p_status text,p_amount int,p_currency text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT coachmode_billing.apply_verified_payment(p_order,p_payment,p_status,p_amount,p_currency)$$;
CREATE FUNCTION public.billing_apply_verified_refund(p_order uuid,p_refund text,p_payment text,p_status text,p_amount int,p_currency text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT coachmode_billing.apply_verified_refund(p_order,p_refund,p_payment,p_status,p_amount,p_currency)$$;
REVOKE ALL ON FUNCTION public.billing_reserve_order(uuid,uuid,text),public.billing_apply_verified_payment(uuid,text,text,int,text),public.billing_apply_verified_refund(uuid,text,text,text,int,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_reserve_order(uuid,uuid,text),public.billing_apply_verified_payment(uuid,text,text,int,text),public.billing_apply_verified_refund(uuid,text,text,text,int,text) TO service_role;
COMMENT ON SCHEMA coachmode_billing IS 'M47: immutable priced purchases and service-verified payments; no live payment endpoint/recurring charges enabled';
NOTIFY pgrst,'reload schema';
