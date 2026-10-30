-- Read-only operational health, M42+. No user identifiers or personal content.
-- Run on a read-only connection; not a migration and not a scheduled job.
WITH n AS (SELECT clock_timestamp() AS tick_at), pending AS (
 SELECT r.id,
 (SELECT count(*) FROM public.referral_client_events c WHERE c.referral_id=r.id) clients,
 count(x.workout_id) workouts,count(DISTINCT x.completed_on) days
 FROM public.trainer_referrals r
 LEFT JOIN public.referral_workout_events x ON x.referral_id=r.id AND x.qualifying
 LEFT JOIN public.workouts w ON w.id=x.workout_id AND w.trainer_id=r.invitee_id AND w.status='completed'
 WHERE r.rewarded_at IS NULL AND r.invitee_id IS NOT NULL AND (x.workout_id IS NULL OR w.id IS NOT NULL)
 GROUP BY r.id
)
SELECT jsonb_build_object(
 'checked_at', (SELECT tick_at FROM n),
 'missing_entitlements', (SELECT count(*) FROM auth.users u LEFT JOIN public.trainer_entitlements e ON e.trainer_id=u.id WHERE e.trainer_id IS NULL),
 'invalid_trial_duration', (SELECT count(*) FROM public.trainer_entitlements WHERE trial_ends_at-trial_started_at<>interval '14 days'),
 'negative_bonus_wallets', (SELECT count(*) FROM public.trainer_referral_wallets WHERE remaining_seconds<0),
 'rewarded_without_ledger', (SELECT count(*) FROM public.trainer_referrals r LEFT JOIN public.referral_reward_ledger l ON l.referral_id=r.id WHERE r.rewarded_at IS NOT NULL AND l.operation_id IS NULL),
 'ledger_without_reward_mark', (SELECT count(*) FROM public.referral_reward_ledger l JOIN public.trainer_referrals r ON r.id=l.referral_id WHERE r.rewarded_at IS NULL),
 'qualified_without_reward', (SELECT count(*) FROM pending WHERE clients>=2 AND workouts>=5 AND days>=3),
 'missing_wallet_for_rewards', (SELECT count(*) FROM public.referral_reward_ledger l LEFT JOIN public.trainer_referral_wallets w USING(trainer_id) WHERE w.trainer_id IS NULL),
 'duplicate_reward_relations', (SELECT count(*) FROM (SELECT referral_id FROM public.referral_reward_ledger GROUP BY referral_id HAVING count(*)>1) s),
 'overallocated_free_slots', (SELECT count(*) FROM (SELECT trainer_id FROM public.trainer_client_access WHERE slot IS NOT NULL GROUP BY trainer_id HAVING count(*)>3) s),
 'invalid_grace_deadlines', (SELECT count(*) FROM public.workout_start_receipts WHERE completion_deadline<>trial_ends_at+interval '3 hours')
) AS subscription_referral_health;
