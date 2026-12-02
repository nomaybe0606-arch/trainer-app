-- AI operational records. Existing clients, workouts and their atomic RPCs are unchanged.
create table public.coachflow_ai_accounts (
 trainer_id uuid primary key references auth.users(id), metadata jsonb not null,
 ceiling_micros bigint not null check(ceiling_micros>0), max_calls integer not null check(max_calls>0),
 mode text not null default 'preparing' check(mode in('preparing','relational','paused')),
 legacy_checksum text, manifest jsonb, updated_at timestamptz not null default now()
);
create table public.coachflow_ai_locks (
 trainer_id uuid not null references public.coachflow_ai_accounts(trainer_id), entity_key text not null,
 token uuid not null, operation_id text not null, until_at timestamptz not null,
 primary key(trainer_id,entity_key)
);
do $$ declare name text; begin
 foreach name in array array['conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links'] loop
  execute format('create table public.coachflow_ai_%I (trainer_id uuid not null references public.coachflow_ai_accounts(trainer_id), record_key text not null, conversation_id text, operation_id text, value jsonb not null, revision bigint not null default 1, updated_at timestamptz not null default now(), primary key(trainer_id,record_key))',name);
  execute format('create index on public.coachflow_ai_%I (trainer_id,conversation_id)',name);
  execute format('create index on public.coachflow_ai_%I (trainer_id,operation_id)',name);
 end loop;
end $$;

-- Service-only writers, owner-only readers for product data. Diagnostics and finances never
-- become a browser-writable API. Every server endpoint independently verifies Auth and beta owner.
do $$ declare name text; begin
 foreach name in array array['accounts','locks','conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links'] loop
  execute format('alter table public.coachflow_ai_%I enable row level security',name);
  execute format('revoke all on public.coachflow_ai_%I from public,anon,authenticated',name);
  execute format('grant select,insert,update on public.coachflow_ai_%I to service_role',name);
  if name in('conversations','messages','operations','drafts') then
   execute format('grant select on public.coachflow_ai_%I to authenticated',name);
   execute format('create policy own_ai_records on public.coachflow_ai_%I for select to authenticated using (trainer_id=(select auth.uid()))',name);
  end if;
 end loop;
end $$;

create function public.coachflow_ai_lock(p_owner uuid,p_token uuid,p_operation text,p_entities text[])
returns void language plpgsql security definer set search_path='' as $$
declare k text; begin
 if not exists(select 1 from public.coachflow_ai_accounts where trainer_id=p_owner and mode='relational') then raise exception 'AI relational storage inactive';end if;
 if cardinality(p_entities)>110 or length(p_operation)>180 then raise exception 'Invalid AI lock scope';end if;
 foreach k in array (select array_agg(distinct v order by v) from unnest(p_entities) v) loop
  if exists(select 1 from public.coachflow_ai_steps s where s.trainer_id=p_owner and s.operation_id is distinct from p_operation and s.value->>'kind'='domain' and s.value->'data'->>'status' in('pending','uncertain') and (k='client:'||(s.value->'data'->'resource'->>'clientId') or k='workout:'||(s.value->'data'->'resource'->>'workoutId')) and not exists(select 1 from public.coachflow_ai_locks l where l.trainer_id=p_owner and l.operation_id=s.operation_id and l.until_at>now())) then raise exception 'Previous domain write is not yet confirmed' using errcode='55P03';end if;
  insert into public.coachflow_ai_locks(trainer_id,entity_key,token,operation_id,until_at)
   values(p_owner,k,p_token,p_operation,now()+interval '10 minutes') on conflict do nothing;
  update public.coachflow_ai_locks set token=p_token,operation_id=p_operation,until_at=now()+interval '10 minutes'
   where trainer_id=p_owner and entity_key=k and (token=p_token or until_at<now());
  if not found then raise exception 'Conflicting AI operation is still running' using errcode='55P03';end if;
 end loop;
end $$;

create function public.coachflow_ai_read(p_owner uuid,p_conversation text default null,p_operation text default null,p_status boolean default false,p_step_keys text[] default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; rows jsonb:='[]'; t text; v jsonb;begin
 select jsonb_build_object('metadata',metadata,'ceiling',ceiling_micros,'mode',mode) into result from public.coachflow_ai_accounts where trainer_id=p_owner;
 if result is null then raise exception 'AI account not migrated';end if;
 if p_status then
  select coalesce(jsonb_agg(jsonb_build_object('kind','operations','key',record_key,'value',value,'revision',revision,'conversation',conversation_id,'operation',operation_id)),'[]') into rows
   from public.coachflow_ai_operations where trainer_id=p_owner and operation_id=p_operation;
  select coalesce(jsonb_agg(jsonb_build_object('kind','steps','key',record_key,'value',value,'revision',revision,'conversation',conversation_id,'operation',operation_id)),'[]') into v from public.coachflow_ai_steps where trainer_id=p_owner and (record_key='field:planning:'||p_operation or operation_id=p_operation and value->>'kind'='domain');rows:=rows||v;
 else
  foreach t in array array['conversations','messages','operations','steps','drafts','usage','credit_lots','credit_ledger','context','workout_links'] loop
   execute format($q$select coalesce(jsonb_agg(jsonb_build_object('kind',%L,'key',record_key,'value',value,'revision',revision,'conversation',conversation_id,'operation',operation_id)),'[]') from public.coachflow_ai_%I
    where trainer_id=$1 and case
     when %L='conversations' then record_key=$2
     when %L in('messages','drafts','workout_links') then conversation_id=$2
     when %L='operations' then operation_id=$3 or record_key=(select record_key from public.coachflow_ai_operations where trainer_id=$1 and conversation_id=$2 and value->>'status'='completed' order by updated_at desc limit 1)
     when %L='steps' then operation_id=$3 or record_key=any($4) or record_key=(select record_key from public.coachflow_ai_steps where trainer_id=$1 and conversation_id=$2 and value->>'kind'='quote' order by updated_at desc limit 1) or (conversation_id=$2 and (value->>'kind'='quote' and (value->'data'->>'expiresAt')::numeric>extract(epoch from now())*1000 or value->>'kind'='domain' and value->'data'->>'status' in('pending','uncertain')))
     when %L='usage' then operation_id=$3
     when %L='credit_ledger' then record_key=$3 or value->>'status'='held'
     else true end$q$,t,t,t,t,t,t,t,t) into v using p_owner,p_conversation,p_operation,p_step_keys;
   rows:=rows||v;
  end loop;
 end if;
 -- Reservation summaries are small; raw prompts, responses, SSE events and versions are excluded.
 if not p_status or p_operation='__finance__' then select coalesce(jsonb_agg(jsonb_build_object('kind','reservations','key',r.record_key,'revision',r.revision,'operation',r.operation_id,'conversation',r.conversation_id,'value',r.value||jsonb_build_object('active',r.value->>'status'='reserved' and exists(select 1 from public.coachflow_ai_locks l where l.trainer_id=p_owner and l.operation_id=r.operation_id and l.until_at>now())))),'[]') into v from public.coachflow_ai_reservations r where trainer_id=p_owner;else v:='[]';end if;
 rows:=rows||v;
 select coalesce(jsonb_agg(case when x->>'kind'='operations' then x||jsonb_build_object('active',exists(select 1 from public.coachflow_ai_locks l where l.trainer_id=p_owner and l.operation_id=x->>'operation' and l.until_at>now())) else x end),'[]') into rows from jsonb_array_elements(rows) x;
 return result||jsonb_build_object('records',rows,'conversations',case when p_status then '[]'::jsonb else (select coalesce(jsonb_agg(jsonb_build_object('id',value->'chat'->>'id','title',value->'chat'->>'title') order by updated_at desc),'[]') from public.coachflow_ai_conversations where trainer_id=p_owner and record_key like 'field:%') end);
end $$;

create function public.coachflow_ai_open(p_owner uuid,p_token uuid,p_operation text,p_conversation text,p_action text,p_write boolean,p_input_hash text,p_step_keys text[] default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare c text:=p_conversation;old_value jsonb;result jsonb;begin
 if exists(select 1 from public.coachflow_ai_accounts where trainer_id=p_owner and (mode in('preparing','paused') or metadata->>'featureDisabled'='true')) then return (select jsonb_build_object('metadata',metadata||jsonb_build_object('featureDisabled',true),'ceiling',ceiling_micros,'mode',mode,'records','[]'::jsonb,'conversations','[]'::jsonb) from public.coachflow_ai_accounts where trainer_id=p_owner);end if;
 if not exists(select 1 from public.coachflow_ai_accounts where trainer_id=p_owner and mode='relational') then raise exception 'AI relational storage unavailable';end if;
 select value,coalesce(c,conversation_id) into old_value,c from public.coachflow_ai_operations where trainer_id=p_owner and record_key='field:'||p_operation;
 if c is null then select conversation_id into c from public.coachflow_ai_steps where trainer_id=p_owner and record_key=any(p_step_keys) limit 1;end if;
 if c is null then select record_key into c from public.coachflow_ai_conversations where trainer_id=p_owner and record_key like 'field:%' order by updated_at desc limit 1;end if;
 if p_conversation is not null then c:=p_conversation;end if;
 if c is not null and not exists(select 1 from public.coachflow_ai_conversations where trainer_id=p_owner and record_key=c) then raise exception 'AI conversation not owned';end if;
 if p_write then
  if p_action in('submit','quote') and old_value->>'submissionHash' is not null and old_value->>'submissionHash'<>p_input_hash then raise exception 'AI operation identifier reused' using errcode='40001';end if;
  if not coalesce(p_action='submit' and old_value->>'status' in('completed','confirmation_required','failed') or p_action<>'submit' and old_value->>'status' in('completed','failed') and p_action<>'performance',false) then
   perform public.coachflow_ai_lock(p_owner,p_token,p_operation,array[case when p_action in('performance','conversations') then 'operation:'||p_operation else coalesce('conversation:'||c,'operation:'||p_operation) end]);
   insert into public.coachflow_ai_operations(trainer_id,record_key,conversation_id,operation_id,value) values(p_owner,'field:'||p_operation,c,p_operation,jsonb_build_object('owner',p_owner,'status','pending','phase','Анализирую запрос','submissionHash',p_input_hash)) on conflict do nothing;
   if p_action='execute' and old_value->>'status'='confirmation_required' then update public.coachflow_ai_operations set value=(value-'result')||jsonb_build_object('status','pending'),revision=revision+1 where trainer_id=p_owner and record_key='field:'||p_operation;end if;
  end if;
 end if;
 result:=public.coachflow_ai_read(p_owner,c,case when p_action='status' then '__finance__' else p_operation end,p_action in('status','performance') or p_action like 'operations/%' or p_action like 'planning/%' or coalesce(p_action='submit' and old_value->>'status' in('completed','confirmation_required','failed'),false),p_step_keys);
 return result||jsonb_build_object('conversation',c,'lease_until',(select max(until_at) from public.coachflow_ai_locks where trainer_id=p_owner and operation_id=p_operation));
end $$;

create function public.coachflow_ai_write(p_owner uuid,p_token uuid,p_operation text,p_changes jsonb,p_metadata jsonb default null,p_release boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb; t text; current_value jsonb; current_revision bigint; expected bigint; a public.coachflow_ai_accounts%rowtype;
 held bigint; calls integer; lot jsonb; allocation jsonb; amount bigint; needed bigint; charged bigint; previous_charge bigint;result jsonb:='{}';begin
 if not exists(select 1 from public.coachflow_ai_locks where trainer_id=p_owner and token=p_token and operation_id=p_operation and until_at>now()) then raise exception 'AI operation fence expired' using errcode='40001';end if;
 if jsonb_typeof(p_changes)<>'array' or jsonb_array_length(p_changes)>1000 or octet_length(p_changes::text)>4000000 then raise exception 'Invalid AI record batch';end if;
 -- Only a short SQL transaction locks the shared financial account, never the external call.
 select * into a from public.coachflow_ai_accounts where trainer_id=p_owner for update;
 if a.mode<>'relational' then raise exception 'AI writers paused';end if;
 for r in select * from jsonb_array_elements(p_changes) loop
  t:=r->>'kind';if t not in('conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links') then raise exception 'Unknown AI record kind';end if;
  expected:=(r->>'expected')::bigint;current_value:=null;current_revision:=null;
  execute format('select value,revision from public.coachflow_ai_%I where trainer_id=$1 and record_key=$2 for update',t) into current_value,current_revision using p_owner,r->>'key';
  if expected is distinct from current_revision then raise exception 'AI record revision conflict' using errcode='40001';end if;
  if t in('diagnostics','versions','drafts') and current_value is not null and current_value is distinct from r->'value' then raise exception 'Immutable AI record changed';end if;
  if t='usage' and current_value is not null and exists(select 1 from unnest(array['inputTokens','outputTokens','reasoningTokens','cacheReadTokens','cacheWriteTokens','estimatedCost','currency','model','provider','elapsedMs','financialKnown']) field where current_value->'data'->field is distinct from r->'value'->'data'->field) then raise exception 'Immutable AI usage/cost';end if;
  if t='reservations' then
   if current_value is null then
    amount:=(r->'value'->>'reservedMicros')::bigint;
    select coalesce(sum((value->>'reservedMicros')::bigint),0),count(*) filter(where record_key not like '%:overage') into held,calls from public.coachflow_ai_reservations where trainer_id=p_owner;
    if amount<=0 or held+amount>a.ceiling_micros or (r->>'key' not like '%:overage' and (calls>=a.max_calls or exists(select 1 from public.coachflow_ai_reservations z where z.trainer_id=p_owner and (z.value->>'status'='uncertain' or z.value->>'status'='reserved' and not exists(select 1 from public.coachflow_ai_locks l where l.trainer_id=p_owner and l.operation_id=z.operation_id and l.until_at>now()))))) then raise exception 'AI financial limit or uncertain charge';end if;
    if r->>'key' like '%:overage' and not exists(select 1 from public.coachflow_ai_reservations z where z.trainer_id=p_owner and z.record_key=left(r->>'key',length(r->>'key')-8) and z.value->>'status'='reserved') then raise exception 'Invalid overage parent';end if;
   elsif current_value->>'reservedMicros' is distinct from r->'value'->>'reservedMicros' or current_value->>'at' is distinct from r->'value'->>'at' or current_value->>'status' in('completed','uncertain') and current_value->>'status' is distinct from r->'value'->>'status' then raise exception 'Immutable AI financial history';end if;
   if r->'value'->>'status' not in('reserved','completed','uncertain') then raise exception 'Invalid reservation status';end if;
  end if;
  if t='credit_lots' then
   -- Existing balances are changed ONLY by credit settlement below, never by stale snapshots.
   if current_value is not null then continue;end if;
   if r->'value'->>'kind'<>'monthly' or (r->'value'->>'remaining')::integer<>1500 or r->>'key'<>'monthly:'||to_char(now() at time zone 'UTC','YYYY-MM') then raise exception 'Unapproved credit grant';end if;
  end if;
  if t='credit_ledger' then
   if current_value is null then
    if r->'value'->>'status'<>'held' then raise exception 'Credit hold must precede settlement';end if;
    if jsonb_typeof(r->'value'->'allocations')<>'array' or (select count(distinct x->>'lotId') from jsonb_array_elements(r->'value'->'allocations') x)<>jsonb_array_length(r->'value'->'allocations') then raise exception 'Invalid credit allocations';end if;
    needed:=0;
    for allocation in select * from jsonb_array_elements(r->'value'->'allocations') loop
     select value into lot from public.coachflow_ai_credit_lots where trainer_id=p_owner and record_key=allocation->>'lotId' for update;
     select coalesce(sum((x->>'credits')::bigint),0) into held from public.coachflow_ai_credit_ledger h cross join lateral jsonb_array_elements(h.value->'allocations') x where trainer_id=p_owner and h.value->>'status'='held' and x->>'lotId'=allocation->>'lotId';
     amount:=(allocation->>'credits')::bigint;
     if lot is null or (lot->>'expiresAt')::numeric<=extract(epoch from now())*1000 or amount<0 or (lot->>'remaining')::bigint-held<amount then raise exception 'Insufficient AI credits';end if;needed:=needed+amount;
    end loop;
    if needed<>(r->'value'->>'credits')::bigint then raise exception 'Credit allocation mismatch';end if;
   elsif current_value->>'status'='held' and r->'value'->>'status' in('charged','released') then
    if current_value->'allocations' is distinct from r->'value'->'allocations' or current_value->>'credits' is distinct from r->'value'->>'credits' then raise exception 'Credit hold changed';end if;
    charged:=(r->'value'->>'settledCredits')::bigint;
    if charged is null or charged<0 or charged>(current_value->>'credits')::bigint or r->'value'->>'status'='released' and charged<>0 or r->'value'->>'status'='charged' and charged=0 then raise exception 'Invalid credit charge';end if;
    needed:=charged;
    for allocation in select * from jsonb_array_elements(current_value->'allocations') loop
     amount:=least(needed,(allocation->>'credits')::bigint);needed:=needed-amount;
     update public.coachflow_ai_credit_lots set value=jsonb_set(value,'{remaining}',to_jsonb((value->>'remaining')::bigint-amount)),revision=revision+1,updated_at=now() where trainer_id=p_owner and record_key=allocation->>'lotId' and (value->>'remaining')::bigint>=amount;
     if not found then raise exception 'AI credit settlement conflict';end if;
    end loop;
   elsif current_value is distinct from r->'value' then raise exception 'AI credit operation already settled';end if;
  end if;
  if t='operations' and current_value ? 'submissionHash' then r:=jsonb_set(r,'{value}',(r->'value')||jsonb_build_object('submissionHash',current_value->'submissionHash'));end if;
  execute format('insert into public.coachflow_ai_%I(trainer_id,record_key,conversation_id,operation_id,value,revision) values($1,$2,$3,$4,$5,1) on conflict(trainer_id,record_key) do update set value=excluded.value,conversation_id=coalesce(excluded.conversation_id,coachflow_ai_%I.conversation_id),operation_id=coalesce(excluded.operation_id,coachflow_ai_%I.operation_id),revision=coachflow_ai_%I.revision+1,updated_at=now() returning revision',t,t,t,t) into current_revision using p_owner,r->>'key',r->>'conversation',r->>'operation',r->'value';
  result:=result||jsonb_build_object(t||':'||(r->>'key'),current_revision);
 end loop;
 -- Metadata is small and contains configuration/session IDs only, never accumulated history.
 if p_metadata is not null then
  if a.metadata->'authorization' is distinct from p_metadata->'authorization' then raise exception 'Financial authorization cannot change via runtime';end if;
  update public.coachflow_ai_accounts set metadata=p_metadata,updated_at=now() where trainer_id=p_owner;
 end if;
 if p_release then update public.coachflow_ai_locks set until_at=now() where trainer_id=p_owner and token=p_token;
 else update public.coachflow_ai_locks set until_at=now()+interval '10 minutes' where trainer_id=p_owner and token=p_token;end if;
 return result;
end $$;

-- A migration inserts individually verifiable records while runtime writers are disabled.
create function public.coachflow_ai_recover(p_owner uuid,p_operation text,p_token uuid,p_receipts jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.coachflow_ai_operations%rowtype;s public.coachflow_ai_steps%rowtype;q jsonb;receipt jsonb;item jsonb;result jsonb;results jsonb:='[]';refs jsonb:='[]';draft record;convo public.coachflow_ai_conversations%rowtype;next_sequence bigint;unknown_steps boolean:=false;original_message text;mid text;rid text;begin
 select * into job from public.coachflow_ai_operations where trainer_id=p_owner and record_key='field:'||p_operation;
 if job.trainer_id is null then return jsonb_build_object('status','not_received');end if;
 if job.value->>'status'<>'pending' then return job.value;end if;
 if exists(select 1 from public.coachflow_ai_locks where trainer_id=p_owner and operation_id=p_operation and until_at>now()) then return jsonb_build_object('status','pending','phase',job.value->>'phase');end if;
 perform public.coachflow_ai_lock(p_owner,p_token,p_operation,array[coalesce('conversation:'||job.conversation_id,'operation:'||p_operation)]);
 select * into job from public.coachflow_ai_operations where trainer_id=p_owner and record_key='field:'||p_operation for update;
 if job.value->>'status'<>'pending' then update public.coachflow_ai_locks set until_at=now() where trainer_id=p_owner and token=p_token;return job.value;end if;
 for s in select * from public.coachflow_ai_steps where trainer_id=p_owner and operation_id=p_operation and value->>'kind'='domain' loop
  if s.value->'data'->>'status' in('pending','uncertain') then
   select x into item from jsonb_array_elements(p_receipts) x where x->>'key'=s.record_key;
   receipt:=null;
   if s.value->'data'->'resource'->>'kind'='workout' then
    select response into receipt from coachflow_private.workout_write_operations where trainer_id=p_owner and operation_id=(item->>'id')::uuid;
    if receipt->'snapshot'->>'trainer_id' is distinct from p_owner::text then receipt:=null;end if;
   elsif s.value->'data'->'resource'->>'kind'='client' then
    select jsonb_build_object('id',id,'row',to_jsonb(c)) into receipt from public.clients c where trainer_id=p_owner and id=(item->>'id')::uuid;
   end if;
   if receipt is not null then
    s.value:=jsonb_set(s.value,'{data}',((s.value->'data')-'error')||jsonb_build_object('status','completed','result',receipt));
    update public.coachflow_ai_steps set value=s.value,revision=revision+1,updated_at=now() where trainer_id=p_owner and record_key=s.record_key;
   else unknown_steps:=true;end if;
  end if;
  if s.value->'data'->>'status'='completed' then
   receipt:=s.value->'data'->'result';
   if receipt->'snapshot' is not null then
    results:=results||jsonb_build_array(jsonb_build_object('action','save_training','success',true,'clientId',receipt->'snapshot'->>'client_id','savedId',receipt->>'workout_id','message',case when receipt->'snapshot'->>'status'='completed' then 'Завершённая тренировка подтверждена базой.' else 'Сохранение тренировки подтверждено базой.' end));
    for draft in select * from public.coachflow_ai_drafts where trainer_id=p_owner and operation_id=p_operation and value->>'clientId'=receipt->'snapshot'->>'client_id' order by (value->>'revision')::bigint desc limit 1 loop
     refs:=refs||jsonb_build_array(draft.record_key);
     insert into public.coachflow_ai_workout_links(trainer_id,record_key,conversation_id,operation_id,value) values(p_owner,'field:'||(receipt->>'workout_id'),job.conversation_id,p_operation,jsonb_build_object('key','recovered:'||p_operation,'draftId',draft.value->>'id','draftRevision',draft.value->'revision','draftRef',draft.record_key,'snapshot',((receipt->'snapshot')-'workout_exercises')||jsonb_build_object('workout_exercises','[]'::jsonb))) on conflict do nothing;
    end loop;
   elsif receipt->>'id' is not null then results:=results||jsonb_build_array(jsonb_build_object('action','create_client','success',true,'savedId',receipt->>'id','clientId',receipt->>'id','message','Создание клиента подтверждено базой.'));end if;
  end if;
 end loop;
 -- No external request is repeated. Expired in-flight reservations remain held and become uncertain.
 perform 1 from public.coachflow_ai_accounts where trainer_id=p_owner for update;
 update public.coachflow_ai_reservations set value=jsonb_set(value,'{status}','"uncertain"'),revision=revision+1 where trainer_id=p_owner and operation_id=p_operation and value->>'status'='reserved';
 -- An interrupted technical operation does not debit user credits. Settled charges are immutable.
 update public.coachflow_ai_credit_ledger set value=value||jsonb_build_object('status','released','settledCredits',0),revision=revision+1 where trainer_id=p_owner and record_key=p_operation and value->>'status'='held';
 if jsonb_array_length(results)>0 and job.conversation_id is not null then
  results:=results||jsonb_build_array(jsonb_build_object('action','recovery','success',false,'message',case when unknown_steps then 'Остальные действия не подтверждены. Их запись и обращение к модели автоматически не повторялись.' else 'Выполнение было прервано. Подтверждены только перечисленные действия; остальные не запускались повторно.' end));
  select * into convo from public.coachflow_ai_conversations where trainer_id=p_owner and record_key=job.conversation_id for update;
  select coalesce(max((value->>'sequence')::bigint),-1)+1 into next_sequence from public.coachflow_ai_messages where trainer_id=p_owner and conversation_id=job.conversation_id and value->>'channel'='chat';
  select value->'data'->'intent'->>'message' into original_message from public.coachflow_ai_steps where trainer_id=p_owner and operation_id=p_operation and value->>'kind'='quote' limit 1;
  if original_message is not null then
   mid:='recovered-user-'||p_operation;
   insert into public.coachflow_ai_messages(trainer_id,record_key,conversation_id,operation_id,value) values(p_owner,job.conversation_id||':chat:'||mid,job.conversation_id,p_operation,jsonb_build_object('channel','chat','sequence',next_sequence,'message',jsonb_build_object('id',mid,'role','user','text',original_message))) on conflict do nothing;next_sequence:=next_sequence+1;
  end if;
  mid:='recovered-result-'||p_operation;
  insert into public.coachflow_ai_messages(trainer_id,record_key,conversation_id,operation_id,value) values(p_owner,job.conversation_id||':chat:'||mid,job.conversation_id,p_operation,jsonb_build_object('channel','chat','sequence',next_sequence,'message',jsonb_build_object('id',mid,'role','assistant','text','Восстановлен подтверждённый результат запроса.','results',results),'draftRefs',refs)) on conflict do nothing;
  update public.coachflow_ai_conversations set value=jsonb_set(value,'{chat,revision}',to_jsonb((value->'chat'->>'revision')::bigint+1)),revision=revision+1 where trainer_id=p_owner and record_key=job.conversation_id;
  result:=jsonb_build_object('status','completed','result',jsonb_build_object('kind','reload-conversation','conversationId',substring(job.conversation_id from 7)),'progress',results);
 else result:=jsonb_build_object('status','failed','error','Выполнение прервано; сохранение новых данных не подтверждено. Повторных обращений к модели и списания AI-кредитов не было.','progress',results);end if;
 update public.coachflow_ai_operations set value=value||result,revision=revision+1,updated_at=now() where trainer_id=p_owner and record_key=job.record_key;
 insert into public.coachflow_ai_diagnostics(trainer_id,record_key,operation_id,value) values(p_owner,'recovery:'||p_operation,p_operation,jsonb_build_object('name','recovery/'||p_operation,'data',jsonb_build_object('at',now(),'result',result,'automaticProviderRetry',false,'userCredits',0))) on conflict do nothing;
 update public.coachflow_ai_locks set until_at=now() where trainer_id=p_owner and token=p_token;
 return result;
end $$;

create function public.coachflow_ai_import(p_owner uuid,p_metadata jsonb,p_rows jsonb,p_expected_legacy text)
returns void language plpgsql security definer set search_path='' as $$
declare r jsonb; t text; legacy jsonb;begin
 select payload into legacy from public.coachflow_ai_beta_state where trainer_id=p_owner and (lease_until is null or lease_until<now()) for update;
 if legacy is null or md5(legacy::text)<>p_expected_legacy then raise exception 'Legacy changed or writer still active';end if;
 insert into public.coachflow_ai_accounts(trainer_id,metadata,ceiling_micros,max_calls,legacy_checksum) values(p_owner,p_metadata,(legacy->'budget'->>'ceilingMicros')::bigint,(legacy->'authorization'->'policy'->>'maxRequests')::integer,p_expected_legacy);
 for r in select * from jsonb_array_elements(p_rows) loop
  t:=r->>'kind';if t not in('conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links') then raise exception 'Invalid import kind';end if;
  execute format('insert into public.coachflow_ai_%I(trainer_id,record_key,conversation_id,operation_id,value) values($1,$2,$3,$4,$5)',t) using p_owner,r->>'key',r->>'conversation',r->>'operation',r->'value';
 end loop;
end $$;
create function public.coachflow_ai_activate(p_owner uuid,p_manifest jsonb,p_expected_legacy text)
returns void language plpgsql security definer set search_path='' as $$
declare t text;n bigint;begin
 perform 1 from public.coachflow_ai_beta_state where trainer_id=p_owner and md5(payload::text)=p_expected_legacy and (lease_until is null or lease_until<now()) for update;
 if not found then raise exception 'Legacy changed before activation';end if;
 for t in select jsonb_object_keys(p_manifest->'counts') loop
  if t not in('conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links') then raise exception 'Invalid manifest table';end if;
  execute format('select count(*) from public.coachflow_ai_%I where trainer_id=$1',t) into n using p_owner;
  if n<>(p_manifest->'counts'->>t)::bigint then raise exception 'AI migration count mismatch: %',t;end if;
 end loop;
 update public.coachflow_ai_accounts set mode='relational',manifest=p_manifest where trainer_id=p_owner and mode='preparing' and legacy_checksum=p_expected_legacy;
 if not found then raise exception 'AI migration not prepared';end if;
end $$;
create function public.coachflow_ai_legacy_frozen() returns trigger language plpgsql security definer set search_path='' as $$begin
 if exists(select 1 from public.coachflow_ai_accounts where trainer_id=old.trainer_id) then raise exception 'Legacy AI archive is immutable; use relational operations';end if;if tg_op='UPDATE' then return new;else return old;end if;end $$;
create trigger coachflow_ai_legacy_immutable before update or delete on public.coachflow_ai_beta_state for each row execute function public.coachflow_ai_legacy_frozen();
revoke all on function public.coachflow_ai_legacy_frozen() from public,anon,authenticated;
do $$ declare f record;begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('coachflow_ai_lock','coachflow_ai_read','coachflow_ai_open','coachflow_ai_write','coachflow_ai_recover','coachflow_ai_import','coachflow_ai_activate') loop
  execute 'revoke all on function '||f.signature||' from public,anon,authenticated';
  execute 'grant execute on function '||f.signature||' to service_role';
 end loop;
end $$;
comment on table public.coachflow_ai_accounts is 'Closed beta AI relational switch; immutable original state retained. Pause AI to rollback code; never resume legacy writers after cutover.';
