create table network_economy.sources (
 destination text primary key references public.network_destinations,
 identity text not null check (identity in ('linked','oidc_subject')),
 enabled boolean not null default false,
 per_minute integer not null default 600 check (per_minute between 10 and 10000)
);
insert into network_economy.sources(destination,identity) values
 ('killer-among-us','oidc_subject'),('guest-list','linked'),('poker','linked'),('shyst','linked');
create table network_economy.event_types (
 code text primary key check (code ~ '^[a-z0-9-]+\.[a-z0-9_]+$'),
 destination text references network_economy.sources,
 multiplicity text not null default 'match' check(multiplicity in ('match','objective')),
 role_dependent boolean not null default false,
 verified boolean not null default false,
 check ((destination is null and code in ('network.mission_completed','network.match_completed','network.match_won')) or
        (destination is not null and split_part(code,'.',1)=destination))
);
insert into network_economy.event_types(code,destination,multiplicity,role_dependent,verified)
select 'killer-among-us.'||event,'killer-among-us',multiplicity,role_required,false from (values
 ('match_started','match',false),('match_completed','match',false),('match_won','match',false),
 ('match_lost','match',false),('killer_victory','match',true),('survivor_victory','match',true),
 ('survivor_escaped','match',true),('generator_completed','objective',true),
 ('survivor_revived','objective',true),('killer_identified','match',true),
 ('player_downed','match',false),('no_downs','match',false),('friend_match_completed','match',false)) e(event,multiplicity,role_required);
insert into network_economy.event_types(code,verified) values
 ('network.mission_completed',true),('network.match_completed',true),('network.match_won',true);

create table network_economy.missions (
 id uuid primary key default gen_random_uuid(),
 code text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{2,63}$'),
 name text not null check (length(trim(name)) between 1 and 80),
 description text not null check (length(trim(description)) between 1 and 500),
 category text not null check(category in ('daily','weekly','street','event')),
 destination text references public.network_destinations,
 event_code text not null references network_economy.event_types,
 alternate_event text references network_economy.event_types,
 conditions jsonb not null default '{}' check (jsonb_typeof(conditions)='object'),
 target integer not null check(target between 1 and 100000),
 difficulty text not null check(difficulty in ('very_easy','easy','standard','challenging','difficult','weekly','major')),
 coin integer not null check(coin between 0 and 100000),
 xp integer not null check(xp between 0 and 100000),
 rewards uuid[] not null default '{}' check(cardinality(rewards)<=12),
 min_level integer not null default 1 check(min_level between 1 and 50),
 weight integer not null default 1 check(weight between 1 and 100),
 state text not null default 'draft' check(state in ('draft','active','archived')),
 starts_at timestamptz,
 ends_at timestamptz,
 check (ends_at is null or starts_at is null or ends_at>starts_at),
 check(category<>'event' or (starts_at is not null and ends_at is not null))
);
create table network_economy.assignments (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles on delete cascade,
 mission uuid not null references network_economy.missions,
 category text not null,
 rotation date not null,
 snapshot jsonb not null,
 count integer not null default 0 check(count>=0),
 assigned_at timestamptz not null default now(),
 expires_at timestamptz,
 completed_at timestamptz,
 claimed_at timestamptz,
 replaced_at timestamptz,
 unique(user_id,mission,rotation),
 check(claimed_at is null or completed_at is not null),
 check(replaced_at is null or completed_at is null)
);
create index network_mission_rotation on network_economy.assignments(user_id,category,rotation);
create index network_mission_pending on network_economy.assignments(user_id,expires_at)
 where completed_at is null and replaced_at is null;
create table network_economy.rerolls (
 user_id uuid references public.profiles on delete cascade,
 rotation date, assignment uuid not null references network_economy.assignments on delete cascade,
 primary key(user_id,rotation)
);
create table network_economy.events (
 destination text references network_economy.sources,
 event_id text,
 code text not null references network_economy.event_types,
 version integer not null check(version=1),
 match_id text not null,
 user_id uuid not null references public.profiles on delete cascade,
 objective text not null,
 occurred_at timestamptz not null,
 received_at timestamptz not null default now(),
 metadata jsonb not null,
 primary key(destination,event_id),
 unique(destination,match_id,user_id,code,objective)
);
create index network_events_user on network_economy.events(user_id,occurred_at desc);
create table network_economy.event_windows (
 destination text references network_economy.sources, minute timestamptz,
 requests bigint not null default 1,
 accepted bigint not null default 0,
 duplicates bigint not null default 0,
 rejected bigint not null default 0,
 primary key(destination,minute)
);
create table network_economy.member_event_days (
 user_id uuid references public.profiles on delete cascade, destination text references network_economy.sources, day date,
 accepted integer not null default 1, primary key(user_id,destination,day)
);

create function network_economy.source_ready(p_event text) returns boolean language sql stable set search_path='' as $$
 select exists(select from network_economy.event_types e
   left join network_economy.sources s on s.destination=e.destination
   left join public.network_destination_catalog_v1 c on c.slug=s.destination
   where e.code=p_event and e.verified and (
    e.code='network.mission_completed' or (s.enabled and c.availability='available')
    or (e.destination is null and exists(select from network_economy.event_types g
      join network_economy.sources enabled_source on enabled_source.destination=g.destination
      join public.network_destination_catalog_v1 listed on listed.slug=g.destination
      where g.verified and enabled_source.enabled and listed.availability='available'
        and split_part(g.code,'.',2)=split_part(p_event,'.',2)))
   ))
$$;
create function network_economy.mission_eligible(p_user uuid,m network_economy.missions,p_time timestamptz)
returns boolean language sql stable set search_path='' as $$
 select m.state='active' and coalesce(m.starts_at,'-infinity')<=p_time and coalesce(m.ends_at,'infinity')>p_time
   and (m.category<>'event' or (select event_missions from network_economy.settings))
   and (network_economy.rep(p_user)->>'level')::int>=m.min_level
   and network_economy.source_ready(m.event_code)
   and (m.alternate_event is null or network_economy.source_ready(m.alternate_event))
   and (m.category not in ('daily','weekly') or not (select role_dependent from network_economy.event_types where code=m.event_code)
        or exists(select from network_economy.event_types e where e.code=m.alternate_event and not e.role_dependent))
   and (m.destination is null or exists(select from public.network_destination_catalog_v1 c
        left join network_economy.sources s on s.destination=c.slug
        where c.slug=m.destination and c.availability='available'
         and (s.identity='oidc_subject' or exists(select from public.game_links l where l.user_id=p_user and l.game_key=c.game_key))))
$$;
create function network_economy.rotate(p_user uuid,p_time timestamptz) returns void
language plpgsql set search_path='' as $$
declare category_key text; starts date; deadline timestamptz; slots integer; taken integer;
begin
 perform network_economy.lock_member(p_user);
 foreach category_key in array array['daily','weekly','street','event'] loop
   starts:=case category_key when 'daily' then (p_time at time zone 'UTC')::date
    when 'weekly' then date_trunc('week',p_time at time zone 'UTC')::date else '-infinity'::date end;
   deadline:=case category_key when 'daily' then (starts+1)::timestamp at time zone 'UTC'
    when 'weekly' then (starts+7)::timestamp at time zone 'UTC' else null end;
   select case category_key when 'daily' then daily_slots when 'weekly' then weekly_slots else null end
    into slots from network_economy.settings;
   select count(*) into taken from network_economy.assignments a
     where a.user_id=p_user and a.category=category_key and a.rotation=starts and a.replaced_at is null;
   insert into network_economy.assignments(user_id,mission,category,rotation,snapshot,assigned_at,expires_at)
   select p_user,m.id,m.category,starts,to_jsonb(m),p_time,least(deadline,m.ends_at)
   from network_economy.missions m
   where m.category=category_key and network_economy.mission_eligible(p_user,m,p_time)
     and not exists(select from network_economy.assignments a where a.user_id=p_user and a.mission=m.id and a.rotation=starts)
   order by case when slots is not null then -ln(greatest(random(),0.0000000001))/m.weight end,m.id
   limit greatest(slots-taken,0) + case when slots is null then 100000 else 0 end
   on conflict do nothing;
 end loop;
end $$;

create function network_economy.progress(p_user uuid,p_code text,p_time timestamptz,p_metadata jsonb)
returns integer language plpgsql set search_path='' as $$
declare affected integer; finished_categories text[];
begin
 with updated as (
   update network_economy.assignments a
   set count=a.count+1,completed_at=case when a.count+1=(snapshot->>'target')::int then now() end
   where a.user_id=p_user and a.completed_at is null and a.replaced_at is null
     and coalesce(a.expires_at,'infinity')>greatest(p_time,now())
     and (p_time>=a.assigned_at or (a.category in ('daily','weekly','street') and
          p_time>=a.assigned_at-interval '10 minutes' and (p_time at time zone 'UTC')::date>=a.rotation
          and not exists(select from network_economy.rerolls r
            join network_economy.assignments old on old.id=r.assignment
            where r.user_id=p_user and r.rotation=a.rotation and old.replaced_at=a.assigned_at)))
     and p_time>=coalesce((a.snapshot->>'starts_at')::timestamptz,'-infinity')
     and (a.snapshot->>'event_code'=p_code or a.snapshot->>'alternate_event'=p_code)
     and p_metadata @> (a.snapshot->'conditions')
   returning a.category,a.completed_at
 )
 select count(*)::int,array_agg(category) filter (where completed_at is not null)
 into affected,finished_categories from updated;
 if p_code<>'network.mission_completed' and finished_categories is not null then
   perform network_economy.progress(p_user,'network.mission_completed',now(),jsonb_build_object('category',category))
    from unnest(finished_categories) category;
 end if;
 return affected;
end $$;

create function network_economy.receive(p_destination text,p_event text,p_version integer,p_code text,p_match text,
 p_identity text,p_time timestamptz,p_objective text,p_metadata jsonb)
returns text language plpgsql set search_path='' as $$
declare s network_economy.sources; e network_economy.event_types; actor uuid; window_time timestamptz:=date_trunc('minute',clock_timestamp());
 requests_count bigint; verdict text; objective_key text; previous network_economy.events; day_count integer;
begin
 select * into s from network_economy.sources where destination=p_destination;
 if not found then return 'source_disabled'; end if;
 insert into network_economy.event_windows(destination,minute) values(p_destination,window_time)
 on conflict(destination,minute) do update set requests=network_economy.event_windows.requests+1 returning requests into requests_count;
 if requests_count>s.per_minute then
   update network_economy.event_windows set rejected=rejected+1 where destination=p_destination and minute=window_time;
   return 'rate_limited';
 end if;
 select * into e from network_economy.event_types where code=p_code and destination=p_destination;
 if not s.enabled or not (select enabled from network_economy.settings) or not network_economy.source_ready(p_code)
    or e.code is null then
   verdict:='source_disabled';
 elsif p_version is distinct from 1 or p_event is null or p_event !~ '^[a-zA-Z0-9:._-]{1,180}$'
    or p_match is null or p_match !~ '^[a-zA-Z0-9:._-]{1,100}$' or p_time is null or not isfinite(p_time)
    or p_identity is null or length(p_identity) not between 1 and 200
    or jsonb_typeof(p_metadata) is distinct from 'object' or pg_column_size(p_metadata)>2048
    or (e.multiplicity='objective' and (p_objective is null or p_objective !~ '^[a-zA-Z0-9:._-]{1,100}$'))
    or (e.multiplicity='match' and p_objective is not null)
    or (p_destination='poker' and p_code not in ('poker.match_started','poker.match_completed')) then
   verdict:='invalid';
 else
   if s.identity='oidc_subject' and p_identity ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then
     select id into actor from public.profiles where id=p_identity::uuid;
   elsif s.identity='linked' then
     select l.user_id into actor from public.game_links l join public.network_destinations d on d.game_key=l.game_key
      where d.slug=p_destination and l.external_player_id=p_identity;
   end if;
   objective_key:=coalesce(p_objective,'');
   select * into previous from network_economy.events where destination=p_destination and event_id=p_event;
   if previous.event_id is not null then
     verdict:=case when (previous.user_id,previous.code,previous.match_id,previous.objective,previous.occurred_at,previous.metadata)
      is not distinct from (actor,p_code,p_match,objective_key,p_time,p_metadata) then 'duplicate' else 'conflict' end;
   elsif actor is null or p_time<now()-interval '10 minutes' or p_time>now()+interval '30 seconds' then
     verdict:='invalid';
   elsif p_code like '%.friend_match_completed' and not exists(select from public.friendships f
      where f.status='accepted' and ((f.requester=actor and f.addressee::text=p_metadata->>'friend_id') or
          (f.addressee=actor and f.requester::text=p_metadata->>'friend_id'))) then
     verdict:='invalid';
   else
     perform network_economy.lock_member(actor);
     select coalesce(accepted,0) into day_count from network_economy.member_event_days
     where user_id=actor and destination=p_destination and day=(p_time at time zone 'UTC')::date;
     if day_count>=250 then
       verdict:='member_limit';
     else
       insert into network_economy.events(destination,event_id,code,version,match_id,user_id,objective,occurred_at,metadata)
       values(p_destination,p_event,p_code,p_version,p_match,actor,objective_key,p_time,p_metadata) on conflict do nothing;
       if found then
         insert into network_economy.member_event_days values(actor,p_destination,(p_time at time zone 'UTC')::date,1)
         on conflict(user_id,destination,day) do update set accepted=network_economy.member_event_days.accepted+1;
         perform network_economy.rotate(actor,now());
         perform network_economy.progress(actor,p_code,p_time,p_metadata);
         if split_part(p_code,'.',2) in ('match_completed','match_won') then
           perform network_economy.progress(actor,'network.'||split_part(p_code,'.',2),p_time,p_metadata);
         end if;
         verdict:='accepted';
       else
         verdict:='duplicate';
       end if;
     end if;
   end if;
 end if;
 update network_economy.event_windows set accepted=accepted+(verdict='accepted')::int,
  duplicates=duplicates+(verdict='duplicate')::int,rejected=rejected+(verdict not in ('accepted','duplicate'))::int
 where destination=p_destination and minute=window_time;
 return verdict;
end $$;

create function public.network_receive_event_v1(p_destination text,p_event text,p_version integer,p_code text,p_match text,
 p_identity text,p_time timestamptz,p_objective text,p_metadata jsonb)
returns text language sql security definer set search_path='' as $$
 select network_economy.receive(p_destination,p_event,p_version,p_code,p_match,p_identity,p_time,p_objective,p_metadata)
$$;
create function public.network_ingestion_rejection_v1(p_destination text) returns void
language sql security definer set search_path='' as $$
 insert into network_economy.event_windows(destination,minute,requests,rejected)
 select destination,date_trunc('minute',clock_timestamp()),0,1 from network_economy.sources where destination=p_destination
 on conflict(destination,minute) do update set rejected=network_economy.event_windows.rejected+1
$$;

create function public.network_claim_v1(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); a network_economy.assignments; reward uuid; coin integer; xp integer;
begin
 perform network_economy.lock_member(actor);
 select * into a from network_economy.assignments where user_id=actor and id=p_id;
 if a.completed_at is null then raise exception 'Mission is unavailable or incomplete'; end if;
 coin:=(a.snapshot->>'coin')::int; xp:=(a.snapshot->>'xp')::int;
 if a.claimed_at is null then
   perform network_economy.require_enabled();
   update network_economy.assignments set claimed_at=now() where id=a.id;
   perform network_economy.coin(actor,coin,'mission',a.id,a.snapshot->>'name');
   perform network_economy.add_xp(actor,xp,'mission',a.id,a.snapshot->>'name');
   for reward in select value::uuid from jsonb_array_elements_text(a.snapshot->'rewards') loop
     perform network_economy.grant_item(actor,reward,'mission',a.id);
   end loop;
 end if;
 return jsonb_build_object('coin',coin,'xp',xp,'rep',network_economy.rep(actor),'rewards',a.snapshot->'rewards');
end $$;

create function public.network_reroll_v1(p_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); a network_economy.assignments; replacement uuid;
 today date:=(now() at time zone 'UTC')::date;
begin
 perform network_economy.require_enabled();
 perform network_economy.lock_member(actor);
 select * into a from network_economy.assignments where user_id=actor and id=p_id and category='daily'
   and rotation=today and completed_at is null and replaced_at is null and expires_at>now();
 if not found then raise exception 'Only an incomplete current daily can be rerolled'; end if;
 insert into network_economy.rerolls values(actor,today,p_id) on conflict do nothing;
 if not found then raise exception 'Daily reroll already used'; end if;
 update network_economy.assignments set replaced_at=now() where id=p_id;
 perform network_economy.rotate(actor,now());
 select id into replacement from network_economy.assignments where user_id=actor and category='daily'
   and assigned_at=now() and replaced_at is null and rotation=today and id<>p_id order by id limit 1;
 if replacement is null then raise exception 'No eligible replacement is available'; end if;
 return replacement;
end $$;

create function public.network_member_economy_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); config network_economy.settings; today date:=(now() at time zone 'UTC')::date;
begin
 select * into config from network_economy.settings;
 if config.enabled then
   perform network_economy.rotate(actor,now());
   perform network_economy.unlock(actor);
 end if;
 return jsonb_build_object(
   'enabled',config.enabled,'names',config.names,'rep',network_economy.rep(actor),'server_now',now(),
   'daily_reset',(today+1)::timestamp at time zone 'UTC',
   'weekly_reset',(date_trunc('week',today::timestamp)+interval '1 week') at time zone 'UTC',
   'reroll',not exists(select from network_economy.rerolls where user_id=actor and rotation=today),
   'balance',coalesce((select balance from public.game_wallets where user_id=actor and game_key is null),0),
   'unclaimed',(select count(*) from network_economy.assignments where user_id=actor and completed_at is not null and claimed_at is null),
   'history',coalesce((select jsonb_agg(to_jsonb(q)) from (
     select l.id,l.delta,l.source,l.reference_id,l.reason,l.created_at from public.wallet_ledger l
     join public.game_wallets w on w.id=l.wallet_id where w.user_id=actor and w.game_key is null
     order by l.created_at desc,l.id limit 50) q),'[]'),
   'catalog',case when config.enabled then network_economy.catalog(actor,false) else '[]'::jsonb end,
   'stash',network_economy.catalog(actor,true),
   'milestones',coalesce((select jsonb_agg(jsonb_build_object('level',m.level,'id',p.id,'name',p.name,'placeholder',i.placeholder,
      'status',case when exists(select from network_economy.equipped where user_id=actor and product_id=p.id) then 'equipped'
      when exists(select from network_economy.milestone_grants g where g.user_id=actor and g.level=m.level and g.product_id=p.id) then 'unlocked'
      when (network_economy.rep(actor)->>'level')::int>=m.level then 'available' else 'locked' end)
      order by m.level,p.name) from network_economy.milestones m join public.shop_products p on p.id=m.product_id
      join network_economy.items i on i.product_id=p.id),'[]'),
   'missions',coalesce((select jsonb_agg(to_jsonb(q)) from (
     select a.id,a.snapshot->>'name' as name,a.snapshot->>'description' as description,
      a.category,a.snapshot->>'destination' as game,
      a.snapshot->>'difficulty' as difficulty,(a.snapshot->>'target')::int as target,a.count,
      (a.snapshot->>'coin')::int as coin,(a.snapshot->>'xp')::int as xp,a.expires_at,
      coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'rarity',r.name,'color',r.color))
        from jsonb_array_elements_text(a.snapshot->'rewards') v
        join public.shop_products p on p.id=v.value::uuid join network_economy.items i on i.product_id=p.id
        join network_economy.rarities r on r.id=i.rarity),'[]') as rewards,
      case when a.claimed_at is not null then 'claimed' when a.completed_at is not null then 'completed'
        when a.replaced_at is not null then 'replaced' when a.expires_at<=now() then 'expired'
        when a.count>0 then 'in progress' else 'available' end as status
     from network_economy.assignments a where a.user_id=actor
       and (a.completed_at is not null and a.claimed_at is null or category='street' or a.assigned_at>now()-interval '30 days')
     union all
     select null,m.name,m.description,m.category,m.destination,m.difficulty,m.target,0,m.coin,m.xp,m.ends_at,
       '[]'::jsonb,'locked'
     from network_economy.missions m where m.state='active' and m.category in ('street','event')
      and not exists(select from network_economy.assignments a where a.user_id=actor and a.mission=m.id)
     order by expires_at desc nulls last,name
   ) q),'[]'));
end $$;

revoke all on all functions in schema network_economy from public,anon,authenticated;
revoke all on function public.network_receive_event_v1(text,text,integer,text,text,text,timestamptz,text,jsonb),
 public.network_ingestion_rejection_v1(text),public.network_claim_v1(uuid),public.network_reroll_v1(uuid),
 public.network_member_economy_v1() from public,anon,authenticated;
grant execute on function public.network_receive_event_v1(text,text,integer,text,text,text,timestamptz,text,jsonb),
 public.network_ingestion_rejection_v1(text) to service_role;
grant execute on function public.network_claim_v1(uuid),public.network_reroll_v1(uuid),
 public.network_member_economy_v1() to authenticated;
