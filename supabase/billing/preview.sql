-- PREPARATION ONLY: not part of M46, never automatically applied to Cloud or QA.
-- Apply to an isolated M46 rehearsal first. Real payment endpoints stay disabled.
BEGIN;
CREATE SCHEMA coachmode_billing;
REVOKE ALL ON SCHEMA coachmode_billing FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA coachmode_billing TO service_role;
CREATE TABLE coachmode_billing.orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 period text NOT NULL CHECK(period IN('monthly','semiannual')),
 amount_kopecks integer NOT NULL CHECK(amount_kopecks>0),
 currency text NOT NULL DEFAULT 'RUB' CHECK(currency='RUB'),
 welcome boolean NOT NULL,
 status text NOT NULL DEFAULT 'creating' CHECK(status IN('creating','pending','uncertain','succeeded','canceled')),
 provider_payment_id text UNIQUE,
 recurring_consent_at timestamptz,
 recurring_terms_version text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 paid_at timestamptz,
 access_until timestamptz,
 CHECK((recurring_consent_at IS NULL)=(recurring_terms_version IS NULL)),
 UNIQUE(trainer_id,request_id)
);
-- An unknown provider result is NOT canceled by a timeout or by a client retry.
CREATE UNIQUE INDEX one_open_purchase ON coachmode_billing.orders(trainer_id)
 WHERE status IN('creating','pending','uncertain');
CREATE UNIQUE INDEX one_welcome_purchase ON coachmode_billing.orders(trainer_id)
 WHERE welcome AND status='succeeded';
CREATE TABLE coachmode_billing.refunds(
 provider_refund_id text PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES coachmode_billing.orders(id),
 amount_kopecks integer NOT NULL CHECK(amount_kopecks>0),
 status text NOT NULL CHECK(status IN('pending','succeeded','canceled')),
 entitlement_review_required boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE coachmode_billing.renewals(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,
 consent_at timestamptz,
 terms_version text,
 provider_method_id text,
 CHECK(NOT enabled OR (consent_at IS NOT NULL AND terms_version IS NOT NULL AND provider_method_id IS NOT NULL))
);
DO $$DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['orders','refunds','renewals'] LOOP
  EXECUTE format('ALTER TABLE coachmode_billing.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON coachmode_billing.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('GRANT ALL ON coachmode_billing.%I TO service_role',t);
 END LOOP;
END$$;

CREATE FUNCTION public.get_my_billing_quote() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE eligible boolean;BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 eligible:=NOT EXISTS(SELECT 1 FROM coachmode_billing.orders WHERE trainer_id=auth.uid() AND status='succeeded');
 RETURN jsonb_build_object('policy_version','2026-12-07','welcome_eligible',eligible,'payments_enabled',false,
  'monthly_kopecks',CASE WHEN eligible THEN 13900 ELSE 19900 END,
  'semiannual_kopecks',CASE WHEN eligible THEN 59700 ELSE 95500 END);
END$$;
REVOKE ALL ON FUNCTION public.get_my_billing_quote() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_billing_quote() TO authenticated;

-- Only an authenticated backend may call these with the verified Auth user UUID.
-- Do not expose service-role credentials or accept an owner UUID from a browser.
CREATE FUNCTION coachmode_billing.reserve_order(p_trainer uuid,p_request uuid,p_period text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o coachmode_billing.orders;e public.trainer_entitlements;eligible boolean;BEGIN
 IF p_period IS NULL OR p_period NOT IN('monthly','semiannual') OR p_request IS NULL THEN
  RAISE EXCEPTION 'Invalid purchase' USING ERRCODE='23514';END IF;
 SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=p_trainer FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown trainer' USING ERRCODE='42501';END IF;
 IF e.pro_source IS NOT NULL AND e.pro_valid_until IS NULL THEN
  RAISE EXCEPTION 'Unlimited entitlement requires manual reconciliation before purchase' USING ERRCODE='PT409';END IF;
 SELECT * INTO o FROM coachmode_billing.orders WHERE trainer_id=p_trainer AND request_id=p_request;
 IF FOUND THEN
  IF o.period<>p_period THEN RAISE EXCEPTION 'Idempotency payload mismatch' USING ERRCODE='23514';END IF;
  RETURN to_jsonb(o);
 END IF;
 IF EXISTS(SELECT 1 FROM coachmode_billing.orders WHERE trainer_id=p_trainer AND status IN('creating','pending','uncertain')) THEN
  RAISE EXCEPTION 'Purchase already in progress; reconcile provider state' USING ERRCODE='PT409';END IF;
 eligible:=NOT EXISTS(SELECT 1 FROM coachmode_billing.orders WHERE trainer_id=p_trainer AND status='succeeded');
 INSERT INTO coachmode_billing.orders(trainer_id,request_id,period,amount_kopecks,welcome)
 VALUES(p_trainer,p_request,p_period,CASE WHEN p_period='monthly' THEN CASE WHEN eligible THEN 13900 ELSE 19900 END
 ELSE CASE WHEN eligible THEN 59700 ELSE 95500 END END,eligible) RETURNING * INTO o;
 RETURN to_jsonb(o);
END$$;

-- Call ONLY after GET payment from YooKassa with server credentials. Never trust
-- a webhook body as payment evidence. Amount/currency/metadata are checked upstream
-- and checked here again against the locked immutable order snapshot.
CREATE FUNCTION coachmode_billing.apply_verified_payment(p_order uuid,p_payment text,p_status text,p_amount integer,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o coachmode_billing.orders;owner_id uuid;e public.trainer_entitlements;starts timestamptz;ends timestamptz;n timestamptz:=clock_timestamp();BEGIN
 SELECT trainer_id INTO owner_id FROM coachmode_billing.orders WHERE id=p_order;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Unknown order' USING ERRCODE='23514';END IF;
 -- Same lock order as reserve_order, avoiding a reserve/notification deadlock.
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=owner_id FOR UPDATE;
 SELECT * INTO STRICT o FROM coachmode_billing.orders WHERE id=p_order FOR UPDATE;
 IF p_payment IS NULL OR length(p_payment)<1 OR p_amount IS DISTINCT FROM o.amount_kopecks OR p_currency IS DISTINCT FROM o.currency
 OR p_status IS NULL OR p_status NOT IN('pending','succeeded','canceled')
 OR (o.provider_payment_id IS NOT NULL AND o.provider_payment_id<>p_payment) THEN
  RAISE EXCEPTION 'Payment verification mismatch' USING ERRCODE='23514';END IF;
 IF o.status='succeeded' THEN RETURN to_jsonb(o);END IF;
 IF o.status='canceled' AND p_status<>'canceled' THEN RAISE EXCEPTION 'Terminal state conflict' USING ERRCODE='PT409';END IF;
 IF p_status='succeeded' THEN
  IF e.pro_source IS NOT NULL AND e.pro_valid_until IS NULL THEN
   RAISE EXCEPTION 'Unlimited entitlement requires manual reconciliation' USING ERRCODE='PT409';END IF;
  starts:=GREATEST(n,COALESCE(e.pro_valid_until,n),COALESCE(e.trial_ends_at,n));
  ends:=((starts AT TIME ZONE 'Europe/Moscow')+make_interval(months=>CASE WHEN o.period='monthly' THEN 1 ELSE 6 END)) AT TIME ZONE 'Europe/Moscow';
  UPDATE public.trainer_entitlements SET pro_source='billing',pro_valid_from=n,pro_valid_until=ends WHERE trainer_id=owner_id;
  UPDATE coachmode_billing.orders SET status=p_status,provider_payment_id=p_payment,paid_at=n,access_until=ends WHERE id=p_order RETURNING * INTO o;
 ELSE
  UPDATE coachmode_billing.orders SET status=p_status,provider_payment_id=p_payment WHERE id=p_order RETURNING * INTO o;
 END IF;
 RETURN to_jsonb(o);
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA coachmode_billing FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA coachmode_billing TO service_role;
COMMIT;
