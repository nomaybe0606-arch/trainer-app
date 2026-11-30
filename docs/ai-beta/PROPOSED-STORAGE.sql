-- DRAFT FOR OWNER APPROVAL. NOT A MIGRATION; DO NOT APPLY AUTOMATICALLY.
-- Additive isolated synthetic beta storage; no changes to clients/workouts/M44/tariffs.
begin;
create table public.coachflow_ai_beta_state (
 trainer_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null default 0 check (revision >= 0),
 payload jsonb,
 lease_token uuid,
 lease_until timestamptz,
 updated_at timestamptz not null default now(),
 constraint ai_beta_payload_version check (payload is null or payload->>'version'='1')
);
alter table public.coachflow_ai_beta_state enable row level security;
revoke all on public.coachflow_ai_beta_state from public,anon,authenticated;
grant select,insert,update on public.coachflow_ai_beta_state to service_role;
-- No browser grants or RLS policies: direct authenticated access is denied.
create function public.coachflow_ai_beta_acquire(p_trainer_id uuid,p_token uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 insert into public.coachflow_ai_beta_state(trainer_id) values(p_trainer_id) on conflict do nothing;
 update public.coachflow_ai_beta_state set lease_token=p_token,lease_until=now()+interval '20 minutes'
 where trainer_id=p_trainer_id and (lease_until is null or lease_until<now()) returning to_jsonb(coachflow_ai_beta_state.*) into result;
 if result is null then raise exception 'AI beta operation in progress' using errcode='55P03'; end if;
 return result;
end $$;
create function public.coachflow_ai_beta_checkpoint(p_trainer_id uuid,p_token uuid,p_revision bigint,p_payload jsonb,p_release boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare result bigint;
begin
 if p_payload->>'version' is distinct from '1' or octet_length(p_payload::text)>16000000 then raise exception 'Invalid AI beta checkpoint'; end if;
 update public.coachflow_ai_beta_state set payload=p_payload,revision=revision+1,updated_at=now(),
 lease_token=case when p_release then null else p_token end,
 lease_until=case when p_release then null else now()+interval '20 minutes' end
 where trainer_id=p_trainer_id and lease_token=p_token and revision=p_revision and lease_until>now()
 returning revision into result;
 if result is null then raise exception 'AI beta lease/revision conflict' using errcode='40001'; end if;
 return result;
end $$;
revoke all on function public.coachflow_ai_beta_acquire(uuid,uuid) from public,anon,authenticated;
revoke all on function public.coachflow_ai_beta_checkpoint(uuid,uuid,bigint,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.coachflow_ai_beta_acquire(uuid,uuid) to service_role;
grant execute on function public.coachflow_ai_beta_checkpoint(uuid,uuid,bigint,jsonb,boolean) to service_role;
comment on table public.coachflow_ai_beta_state is 'Private closed AI beta: synthetic data only, server-verified owner, durable operations/credits/usage/reservations; no browser access';
commit;
-- Rollback: first AI_BETA_ENABLED=false and drain the lease; export encrypted backup.
-- Keep the table and financial records. Do not DROP/TRUNCATE as a feature rollback.
