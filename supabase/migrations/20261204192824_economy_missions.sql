create table economy.event_types (
  experience text references economy.experiences(key),
  code text check(code ~ '^[a-z][a-z0-9_]{1,47}$'),
  label text not null check(length(trim(label)) between 1 and 80),
  enabled boolean not null default false,
  context_keys text[] not null default '{}' check(context_keys <@ array['match_id','outcome','mode','event_id']),
  earning bigint not null default 0 check(earning between 0 and 9007199254740991),
  primary key(experience,code)
);
insert into economy.event_types(experience,code,label,enabled,context_keys) values
  ('network','event_rsvp','Side quest RSVP',true,array['event_id']),
  ('guest-list','match_completed','Fight finished',false,array['match_id','outcome','mode']),
  ('killer-among-us','match_completed','Match finished',false,array['match_id','outcome','mode']),
  ('killer-among-us','survivor_escaped','Survivor escaped',false,array['match_id','outcome','mode']);

create table economy.events (
  id bigint generated always as identity primary key,
  user_id uuid not null references economy.accounts(user_id),
  experience text not null,
  code text not null,
  reference text not null check(reference ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$'),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  context jsonb not null check(jsonb_typeof(context)='object'),
  earned bigint not null default 0,
  foreign key(experience,code) references economy.event_types(experience,code),
  unique(user_id,experience,code,reference)
);
create index economy_events_stream_idx on economy.events(user_id,experience,received_at desc,id);

create table economy.network_event_outbox (
  user_id uuid references public.profiles(id) on delete cascade,
  event_id uuid not null,
  occurred_at timestamptz not null default now(),
  primary key(user_id,event_id)
);

create table economy.missions (
  id uuid primary key default gen_random_uuid(),
  key text not null check(key ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  version integer not null default 1 check(version>0),
  title text not null check(length(trim(title)) between 1 and 100),
  description text not null default '' check(length(description)<=1000),
  track text not null check(track in ('daily','weekly','game','network','cross-game','lifetime','seasonal','event','hidden','chain')),
  recurrence text not null default 'once' check(recurrence in ('once','daily','weekly')),
  experience text references economy.experiences(key),
  state text not null default 'draft' check(state in ('draft','published','retired')),
  starts_at timestamptz not null,
  ends_at timestamptz check(ends_at>starts_at),
  hidden boolean not null default false,
  sequential boolean not null default false,
  auto_claim boolean not null default false,
  minimum_account_days integer not null default 0 check(minimum_account_days between 0 and 3650),
  currency bigint not null default 0 check(currency between 0 and 9007199254740991),
  unique(key,version)
);
create unique index economy_missions_one_published_idx on economy.missions(key) where state='published';
create index economy_missions_window_idx on economy.missions(starts_at,ends_at) where state='published';

create table economy.objectives (
  mission uuid references economy.missions(id),
  step integer check(step between 1 and 24),
  label text not null check(length(trim(label)) between 1 and 120),
  code text not null check(code ~ '^[a-z][a-z0-9_]{1,47}$'),
  experience text references economy.experiences(key),
  outcome text check(outcome ~ '^[a-z0-9][a-z0-9_-]{0,47}$'),
  distinct_by text not null default 'event' check(distinct_by in ('event','experience','match','event_id')),
  target integer not null check(target between 1 and 100000),
  context_filter jsonb not null default '{}' check(jsonb_typeof(context_filter)='object' and octet_length(context_filter::text)<=512),
  primary key(mission,step)
);
create index economy_objectives_event_idx on economy.objectives(code,experience,mission);
create table economy.mission_prerequisites (
  mission uuid references economy.missions(id),
  required_key text check(required_key ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  primary key(mission,required_key)
);
create table economy.mission_items (
  mission uuid references economy.missions(id),
  item text references economy.items(key),
  primary key(mission,item)
);
create table economy.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references economy.accounts(user_id),
  mission uuid not null references economy.missions(id),
  window_start timestamptz not null,
  window_end timestamptz not null,
  completed_at timestamptz,
  claimed_at timestamptz,
  unique(user_id,mission,window_start)
);
create index economy_runs_recent_idx on economy.runs(user_id,window_start desc,id);
create table economy.progress (
  run uuid references economy.runs(id),
  step integer,
  total integer not null default 0 check(total>=0),
  primary key(run,step)
);
create table economy.contributions (
  run uuid references economy.runs(id),
  step integer,
  token text,
  event_id bigint not null references economy.events(id),
  primary key(run,step,token)
);

create function economy.period(m economy.missions, at_time timestamptz)
returns table(window_start timestamptz, window_end timestamptz)
language sql immutable set search_path='' as $$
  select greatest(m.starts_at,coalesce(reset,m.starts_at)),
    least(coalesce(m.ends_at,'infinity'::timestamptz),coalesce(reset + width,'infinity'::timestamptz))
  from (select case m.recurrence when 'daily' then date_trunc('day',at_time,'UTC')
     when 'weekly' then date_trunc('week',at_time,'UTC') end reset,
     case m.recurrence when 'daily' then interval '24 hours' when 'weekly' then interval '168 hours' end width) q
$$;

create function economy.may_earn(player uuid, units bigint) returns boolean
language sql stable set search_path='' as $$
  select s.enabled and s.daily_reward_cap is not null and
    units::numeric+coalesce((select sum(delta) from economy.ledger where user_id=player
      and kind in ('mission','gameplay','promotion') and at>=date_trunc('day',now(),'UTC')),0)<=s.daily_reward_cap and
    (a.balance::numeric+units)<=9007199254740991
  from economy.settings s join economy.accounts a on a.user_id=player
$$;

create function economy.claim(player uuid, run_id uuid) returns jsonb
language plpgsql set search_path='' as $$
declare r economy.runs; m economy.missions;
begin
  perform economy.lock_account(player);
  select * into r from economy.runs where id=run_id and user_id=player;
  if not found then return economy.reject(player,'claim','mission_not_found'); end if;
  if r.claimed_at is not null then return jsonb_build_object('ok',true,'replayed',true); end if;
  if r.completed_at is null then return economy.reject(player,'claim','mission_incomplete'); end if;
  if now()>=r.window_end then return economy.reject(player,'claim','mission_expired'); end if;
  if not exists(select 1 from economy.settings where enabled) then return jsonb_build_object('ok',false,'error','economy_unavailable'); end if;
  select * into strict m from economy.missions where id=r.mission;
  perform economy.initialize(player);
  if m.currency>0 then
    if not coalesce(economy.may_earn(player,m.currency),false) then
      return jsonb_build_object('ok',false,'error','reward_limit');
    end if;
    perform economy.post(player,m.currency,'mission',m.key,'mission:'||r.id);
  end if;
  insert into economy.entitlement_grants(user_id,item,kind,reference)
    select player,item,'mission','mission:'||r.id from economy.mission_items where mission=m.id;
  update economy.runs set claimed_at=now() where id=r.id;
  return jsonb_build_object('ok',true,'replayed',false,'currency',m.currency::text);
end;
$$;

create function economy.record_event(player uuid,destination text,event_code text,event_ref text,at_time timestamptz,event_context jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  definition economy.event_types;
  event_row economy.events;
  m economy.missions;
  r economy.runs;
  objective economy.objectives;
  period_start timestamptz;
  period_end timestamptz;
  token text;
  current_step integer;
begin
  if not exists(select 1 from public.profiles where id=player) then
    return jsonb_build_object('ok',false,'error','unlinked_account');
  end if;
  select t.* into definition from economy.event_types t join economy.experiences e on e.key=t.experience
    where t.experience=destination and t.code=event_code and t.enabled and e.status='ready';
  if not found then return economy.reject(player,'event','event_unavailable'); end if;
  if event_ref is null or event_ref !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$' or at_time is null
    or at_time>now()+interval '30 seconds' or at_time<now()-interval '24 hours'
    or coalesce(jsonb_typeof(event_context),'null')<>'object' or octet_length(event_context::text)>1024 then
    return economy.reject(player,'event','invalid_event');
  end if;
  if exists(select 1 from jsonb_each(event_context) e where not e.key=any(definition.context_keys)
    or jsonb_typeof(e.value)<>'string' or e.value#>>'{}' !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$') then
    return economy.reject(player,'event','invalid_event_context');
  end if;
  if 'match_id'=any(definition.context_keys) and (event_context->>'match_id' is null or event_ref<>event_context->>'match_id') then
    return economy.reject(player,'event','invalid_match_reference');
  end if;
  perform economy.lock_account(player);
  select * into event_row from economy.events where user_id=player and experience=destination and code=event_code and reference=event_ref;
  if found then
    if (event_row.context,event_row.occurred_at) is distinct from (event_context,at_time) then
      return economy.reject(player,'event','event_conflict');
    end if;
    perform economy.reject(player,'event','duplicate_event');
    return jsonb_build_object('ok',true,'replayed',true,'event_id',event_row.id::text,'earned',event_row.earned::text);
  end if;
  insert into economy.events(user_id,experience,code,reference,occurred_at,context)
    values(player,destination,event_code,event_ref,at_time,event_context) returning * into event_row;
  if definition.earning>0 and coalesce(economy.may_earn(player,definition.earning),false) then
    perform economy.initialize(player);
    if coalesce(economy.may_earn(player,definition.earning),false) then
      perform economy.post(player,definition.earning,'gameplay',destination,'event:'||event_row.id);
      update economy.events set earned=definition.earning where id=event_row.id;
      event_row.earned:=definition.earning;
    end if;
  end if;
  for m in select d.* from economy.missions d
    where d.state='published' and d.starts_at<=now() and (d.ends_at is null or d.ends_at>now())
      and (d.experience is null or d.experience=destination)
      and exists(select 1 from economy.objectives o where o.mission=d.id and o.code=event_code
        and (o.experience is null or o.experience=destination))
      and exists(select 1 from public.profiles p where p.id=player and p.created_at<=now()-make_interval(days=>d.minimum_account_days))
      and not exists(select 1 from economy.mission_prerequisites pre where pre.mission=d.id and not exists(
        select 1 from economy.runs past join economy.missions prior on prior.id=past.mission
        where past.user_id=player and prior.key=pre.required_key and past.completed_at<=now()))
    order by d.key for share of d
  loop
    select window_start,window_end into period_start,period_end from economy.period(m,now());
    -- Delayed events from a closed cycle cannot fund a new cycle.
    if at_time<period_start then continue; end if;
    if exists(select 1 from economy.runs prior join economy.missions pm on pm.id=prior.mission
        where pm.key=m.key and prior.user_id=player and prior.completed_at is not null and prior.mission<>m.id
          and (pm.recurrence='once' or m.recurrence='once' or
            (prior.window_start<period_end and prior.window_end>period_start))) then continue; end if;
    insert into economy.runs(user_id,mission,window_start,window_end)
      values(player,m.id,period_start,period_end) on conflict do nothing;
    select * into strict r from economy.runs
      where user_id=player and mission=m.id and window_start=period_start;
    if r.completed_at is not null then continue; end if;
    select min(o.step) into current_step from economy.objectives o left join economy.progress p on p.run=r.id and p.step=o.step
      where o.mission=m.id and coalesce(p.total,0)<o.target;
    for objective in select o.* from economy.objectives o
      left join economy.progress p on p.run=r.id and p.step=o.step
      where o.mission=m.id and o.code=event_code and (o.experience is null or o.experience=destination)
        and (o.outcome is null or o.outcome=event_context->>'outcome')
        and event_context @> o.context_filter
        and (not m.sequential or o.step=current_step) and coalesce(p.total,0)<o.target order by o.step
    loop
      token:=case objective.distinct_by when 'experience' then destination
        when 'match' then destination||':'||(event_context->>'match_id')
        when 'event_id' then destination||':'||(event_context->>'event_id')
        else event_row.id::text end;
      if token is null then continue; end if;
      insert into economy.contributions(run,step,token,event_id) values(r.id,objective.step,token,event_row.id)
        on conflict do nothing;
      if found then
        insert into economy.progress(run,step,total) values(r.id,objective.step,1)
          on conflict(run,step) do update set total=economy.progress.total+1;
      end if;
    end loop;
    if current_step is not null and not exists(select 1 from economy.objectives o
        left join economy.progress p on p.run=r.id and p.step=o.step
        where o.mission=m.id and coalesce(p.total,0)<o.target) then
      update economy.runs set completed_at=now() where id=r.id;
      if m.auto_claim then perform economy.claim(player,r.id); end if;
      insert into public.notifications(user_id,title,body) values(player,'Mission complete',m.title||' · Open Mission Center to review your reward.');
    end if;
  end loop;
  return jsonb_build_object('ok',true,'event_id',event_row.id::text,'earned',event_row.earned::text);
end;
$$;

create function economy.capture_rsvp() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into economy.network_event_outbox(user_id,event_id) values(new.user_id,new.event_id)
    on conflict do nothing;
  return new;
end;
$$;
create trigger economy_capture_rsvp after insert on public.network_event_rsvps
  for each row execute function economy.capture_rsvp();

create function economy.drain_network_events(player uuid) returns void language plpgsql set search_path='' as $$
declare pending economy.network_event_outbox;
begin
  if not exists(select 1 from economy.network_event_outbox where user_id=player) then return; end if;
  perform economy.lock_account(player);
  for pending in select * from economy.network_event_outbox where user_id=player order by occurred_at,event_id limit 100 loop
    if pending.occurred_at>=now()-interval '24 hours' then
      perform economy.record_event(player,'network','event_rsvp',pending.event_id::text,pending.occurred_at,
        jsonb_build_object('event_id',pending.event_id));
    end if;
    delete from economy.network_event_outbox where user_id=player and event_id=pending.event_id;
  end loop;
end;
$$;

create function economy.mission_payload(player uuid,destination text default null)
returns jsonb language sql stable set search_path='' as $$
  with available as (
    select m,r.id run_id,r.completed_at,r.claimed_at,p.window_end,
      case when r.claimed_at is not null then 'claimed'
        when p.window_end<=now() then 'expired'
        when r.completed_at is not null then 'claimable'
        when exists(select 1 from economy.mission_prerequisites pre where pre.mission=m.id and not exists(
          select 1 from economy.runs past join economy.missions prior on prior.id=past.mission
          where past.user_id=player and prior.key=pre.required_key and past.completed_at is not null))
         or not exists(select 1 from public.profiles where id=player and
           created_at<=now()-make_interval(days=>m.minimum_account_days)) then 'locked'
        else 'active' end status
    from economy.missions m cross join lateral economy.period(m,now()) p
    left join economy.runs r on r.mission=m.id and r.user_id=player and r.window_start=p.window_start
    where m.state='published' and m.starts_at<=now() and p.window_end>now()
      and (not m.hidden or r.completed_at is not null)
      and not exists(select 1 from economy.runs past join economy.missions pm on pm.id=past.mission
        where past.user_id=player and pm.key=m.key and past.completed_at is not null and past.mission<>m.id
          and (pm.recurrence='once' or m.recurrence='once' or (past.window_start<p.window_end and past.window_end>p.window_start)))
    union all
    select m,r.id,r.completed_at,r.claimed_at,r.window_end,
      case when r.claimed_at is not null then 'claimed'
        when r.completed_at is null or r.window_end<=now() then 'expired' else 'claimable' end
    from economy.runs r join economy.missions m on m.id=r.mission cross join lateral economy.period(m,now()) p
    where r.user_id=player and (r.completed_at is not null or not m.hidden) and
      (r.window_start<>p.window_start or m.state<>'published' or r.window_end<=now())
  ), visible as (
    select a.* from available a where destination is null or (a.m).experience=destination or
      ((a.m).experience is null and exists(select 1 from economy.objectives o
        join economy.event_types t on t.code=o.code and t.experience=destination and t.enabled
        where o.mission=(a.m).id and (o.experience is null or o.experience=destination)))
    order by (a.m).starts_at desc,(a.m).key,a.window_end desc limit 200
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',(a.m).id,'key',(a.m).key,'title',(a.m).title,
    'description',(a.m).description,'track',(a.m).track,'experience',(a.m).experience,
    'recurrence',(a.m).recurrence,'status',a.status,'run_id',a.run_id,
    'ends_at',nullif(a.window_end,'infinity'::timestamptz),'reward_currency',(a.m).currency::text,
    'completed_at',a.completed_at,'claimed_at',a.claimed_at,
    'objectives',(select jsonb_agg(jsonb_build_object('step',o.step,'label',o.label,'target',o.target,
      'progress',coalesce(p.total,0),'experience',o.experience) order by o.step)
      from economy.objectives o left join economy.progress p on p.run=a.run_id and p.step=o.step where o.mission=(a.m).id),
    'items',coalesce((select jsonb_agg(economy.item_payload(i.item) order by i.item)
      from economy.mission_items i where i.mission=(a.m).id),'[]'::jsonb)) order by (a.m).starts_at desc,(a.m).key,a.window_end desc),'[]'::jsonb)
  from visible a
$$;

create function public.economy_missions_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
declare player uuid:=economy.member(auth.uid()); pending uuid;
begin
  perform economy.drain_network_events(player);
  -- Auto claims that hit a temporary daily limit can retry during a later UTC day.
  for pending in select r.id from economy.runs r join economy.missions m on m.id=r.mission
    where r.user_id=player and r.completed_at is not null and r.claimed_at is null
      and now()<r.window_end and m.auto_claim order by r.completed_at,r.id limit 30
  loop perform economy.claim(player,pending); end loop;
  return economy.mission_payload(player);
end;
$$;

create function public.economy_claim_v1(p_run uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare player uuid:=economy.member(auth.uid());
begin
  if not economy.limit_request(player::text,'claim',20) then return jsonb_build_object('ok',false,'error','rate_limited'); end if;
  return economy.claim(player,p_run);
end;
$$;

-- Credentials are provisioned server-to-server and carry authority for exactly one experience.
create table economy.adapter_credentials (
  experience text primary key references economy.experiences(key),
  secret_hash text not null check(secret_hash ~ '^[a-f0-9]{64}$'),
  client_id uuid not null unique
);

create table economy.game_subjects (
  experience text references economy.experiences(key),
  player uuid references public.profiles(id) on delete cascade,
  linked_at timestamptz not null default now(),
  primary key(experience,player)
);

create function public.economy_game_v1(p_experience text,p_key text,p_action text,p_player uuid,
  p_event jsonb default null,p_verified_client uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare occurred timestamptz;
  registered_client uuid;
begin
  if coalesce(p_key,'') !~ '^[a-f0-9]{64}$' or p_experience='network'
    or not exists(select 1 from economy.adapter_credentials c join economy.experiences e on e.key=c.experience
      where c.experience=p_experience and e.status='ready' and c.secret_hash=p_key) then
    return jsonb_build_object('ok',false,'error','adapter_unauthorized');
  end if;
  if not economy.limit_request(p_experience,'adapter',600) then return jsonb_build_object('ok',false,'error','rate_limited'); end if;
  if not exists(select 1 from public.profiles where id=p_player) then return jsonb_build_object('ok',false,'error','unlinked_account'); end if;
  if p_action='bind' then
    select client_id into registered_client from economy.adapter_credentials where experience=p_experience;
    if p_verified_client is distinct from registered_client then
      return jsonb_build_object('ok',false,'error','identity_proof_rejected');
    end if;
    insert into economy.game_subjects(experience,player) values(p_experience,p_player) on conflict do nothing;
    return jsonb_build_object('ok',true,'bound',true);
  end if;
  if not exists(select 1 from economy.game_subjects where experience=p_experience and player=p_player) then
    return jsonb_build_object('ok',false,'error','unlinked_account');
  end if;
  if p_action='snapshot' then
    return jsonb_build_object('ok',true,'entitlements',economy.account_payload(p_player,p_experience),
      'missions',economy.mission_payload(p_player,p_experience),
      'rewards',coalesce((select jsonb_agg(jsonb_build_object('reference',e.reference,'code',e.code,'earned',e.earned::text)
        order by e.received_at desc,e.id desc) from (select * from economy.events where user_id=p_player
          and experience=p_experience and earned>0 order by received_at desc,id desc limit 25) e),'[]'::jsonb));
  end if;
  if p_action='event' and exists(select 1 from economy.experiences where key=p_experience and missions) then
    if coalesce(jsonb_typeof(p_event),'null')<>'object' or octet_length(p_event::text)>4096 then
      return economy.reject(p_player,'event','invalid_event');
    end if;
    begin
      occurred:=(p_event->>'occurred_at')::timestamptz;
    exception when invalid_datetime_format or datetime_field_overflow then
      return economy.reject(p_player,'event','invalid_event');
    end;
    return economy.record_event(p_player,p_experience,p_event->>'code',p_event->>'reference',occurred,
      coalesce(p_event->'context','{}'::jsonb));
  end if;
  return jsonb_build_object('ok',false,'error','unsupported_action');
end;
$$;

revoke all on all tables in schema economy from public,anon,authenticated,service_role;
revoke all on all functions in schema economy from public,anon,authenticated,service_role;
revoke all on function public.economy_missions_v1(),public.economy_claim_v1(uuid),public.economy_game_v1(text,text,text,uuid,jsonb,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.economy_missions_v1(),public.economy_claim_v1(uuid) to authenticated;
grant execute on function public.economy_game_v1(text,text,text,uuid,jsonb,uuid) to service_role;
