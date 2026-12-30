-- Companion records extend the account's active Workshop figure.
create schema deoen_life;
revoke all on schema deoen_life from public, anon, authenticated, service_role;

create table deoen_life.companions (
  user_id uuid primary key references public.profiles on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  roaming boolean not null default true,
  d2d_notifications boolean not null default true,
  discovery_announcements boolean not null default false,
  lifetime_xp bigint not null default 0 check (lifetime_xp >= 0),
  personality text not null default 'deadpan' check (personality in ('deadpan','bold','soft')),
  created_at timestamptz not null default now()
);

create table deoen_life.progression (
  singleton boolean primary key default true check (singleton),
  base integer not null check (base between 1 and 1000000),
  step integer not null check (step between 0 and 1000000),
  cap integer not null check (cap between 1 and 100)
);
insert into deoen_life.progression values (true, 80, 35, 30);

create table deoen_life.unlock_rules (
  id text primary key,
  kind text not null check (kind in ('personality','animation','social','achievement','milestone')),
  name text not null,
  min_level integer not null default 1 check (min_level > 0),
  min_adventures integer not null default 0 check (min_adventures >= 0)
);
insert into deoen_life.unlock_rules values
  ('bold','personality','Bold',2,0), ('soft','personality','Soft',2,0),
  ('return-wave','animation','Return wave',2,0),
  ('friends-share','social','Share with friends',1,1),
  ('first-trip','achievement','Made it back',1,1),
  ('local-problem','milestone','Local problem',3,5);

create table deoen_life.unlocks (
  user_id uuid references deoen_life.companions on delete cascade,
  rule_id text references deoen_life.unlock_rules,
  unlocked_at timestamptz not null default now(),
  primary key (user_id,rule_id)
);

create table deoen_life.xp_sources (
  id text primary key,
  max_xp integer not null check (max_xp between 1 and 100000),
  externally_ingestible boolean not null default false
);
insert into deoen_life.xp_sources values ('adventure',10000,false);
create table deoen_life.xp_events (
  user_id uuid references deoen_life.companions on delete cascade,
  source text references deoen_life.xp_sources,
  reference uuid,
  xp integer not null check (xp > 0),
  created_at timestamptz not null default now(),
  primary key (user_id,source,reference)
);

create table deoen_life.premises (
  id text primary key,
  title text not null,
  description text not null,
  objective text not null,
  tag text not null,
  rarity text not null references network_economy.rarities,
  min_level integer not null default 1 check (min_level > 0),
  duration_seconds integer not null check (duration_seconds between 60 and 604800),
  xp integer not null check (xp between 1 and 10000),
  coin_min integer not null check (coin_min > 0),
  coin_max integer not null check (coin_max between coin_min and 10000),
  coin_units integer not null check (coin_units between 0 and 1000000000),
  enabled boolean not null default true
);

create table deoen_life.locations (
  id text primary key,
  name text not null,
  tags text[] not null check (cardinality(tags)>0)
);
create table deoen_life.characters (
  id text primary key,
  name text not null,
  personality text not null,
  tags text[] not null check (cardinality(tags)>0),
  locations text[] not null default '{}'
);
create table deoen_life.beats (
  id text primary key,
  kind text not null check (kind in ('encounter','complication','twist','excuse','outcome','aftermath','callback')),
  tags text[] not null default '{}',
  voice text check (voice in ('deadpan','bold','soft')),
  rarity text references network_economy.rarities,
  text text not null,
  callback_text text,
  relationship_delta integer not null default 0 check (relationship_delta between -1 and 1)
);

-- A CØIN roll is independent of a single mutually exclusive cosmetic-tier roll.
-- Units are exact billionths of probability; no floats are used in selection.
create table deoen_life.cosmetic_rates (
  rarity text primary key references network_economy.rarities,
  units integer not null check (units between 0 and 1000000000),
  qualifies_for_announcement boolean not null default false
);
insert into deoen_life.cosmetic_rates values ('rare',20000,false),('legendary',200,false),('degen',2,true);
create table deoen_life.loot_pool (
  premise_id text references deoen_life.premises on delete cascade,
  product_id uuid references network_economy.items on delete cascade,
  primary key (premise_id,product_id)
);

create table deoen_life.offers (
  user_id uuid primary key references deoen_life.companions on delete cascade,
  id uuid not null default gen_random_uuid(),
  choices jsonb not null,
  valid_until timestamptz not null
);
create table deoen_life.adventures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references deoen_life.companions on delete cascade,
  premise_id text not null references deoen_life.premises,
  configuration jsonb not null,
  seed uuid not null default gen_random_uuid(),
  started_at timestamptz not null,
  ready_at timestamptz not null,
  claimed_at timestamptz,
  report jsonb,
  signature text,
  shared_entry uuid references network_feed.entries on delete set null,
  check (ready_at > started_at),
  check ((claimed_at is null) = (report is null) and (report is null) = (signature is null))
);
create unique index deoen_one_unsettled_trip on deoen_life.adventures(user_id) where claimed_at is null;
create index deoen_journal on deoen_life.adventures(user_id, ready_at desc,id desc) where claimed_at is not null;

create table deoen_life.encounters (
  adventure_id uuid references deoen_life.adventures on delete cascade,
  character_id text references deoen_life.characters,
  location_id text not null references deoen_life.locations,
  event_id text not null references deoen_life.beats,
  role text not null check (role in ('contact','accomplice')),
  relationship_delta integer not null check (relationship_delta between -1 and 1),
  primary key (adventure_id,character_id)
);
create table deoen_life.relationships (
  user_id uuid references deoen_life.companions on delete cascade,
  character_id text references deoen_life.characters,
  affinity integer not null check (affinity between -10 and 10),
  visits integer not null check (visits > 0),
  last_seen timestamptz not null,
  primary key (user_id,character_id)
);

create table deoen_life.settlements (
  adventure_id uuid primary key references deoen_life.adventures on delete cascade,
  coin integer not null check (coin >= 0),
  wallet_entry uuid,
  xp integer not null check (xp > 0),
  product_id uuid,
  created_at timestamptz not null default now(),
  check ((coin=0) = (wallet_entry is null))
);
create table deoen_life.discoveries (
  id uuid primary key default gen_random_uuid(),
  adventure_id uuid not null unique references deoen_life.adventures on delete cascade,
  discoverer uuid not null references deoen_life.companions on delete cascade,
  deoen_id uuid not null references deoen_life.companions(id) on delete cascade,
  product_id uuid not null,
  rarity text not null references network_economy.rarities,
  discovered_at timestamptz not null default now()
);
create table deoen_life.discovery_events (
  discovery_id uuid primary key references deoen_life.discoveries on delete cascade,
  created_at timestamptz not null default now(),
  published_at timestamptz
);

create table deoen_life.announcements (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  body text not null check (char_length(btrim(body)) between 1 and 3000)
);
insert into deoen_life.announcements values
  (true,false,'THE IMPOSSIBLE JUST FUCKING HAPPENED.','A DeØen just recovered a mythical cosmetic on an adventure.');

create table deoen_life.messages (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.profiles on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  request_id uuid not null,
  reply_to uuid references deoen_life.messages on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  delivered_at timestamptz not null default now(),
  read_at timestamptz,
  unique (sender,request_id),
  check (sender<>recipient)
);
create index deoen_inbox on deoen_life.messages(recipient, delivered_at desc,id desc);
create index deoen_unread on deoen_life.messages(recipient,sender) where read_at is null;
create index deoen_message_rate on deoen_life.messages(sender, delivered_at desc);

-- Tables stay private even if somebody later adds the schema to PostgREST.
do $$
declare table_name text;
begin
  for table_name in select tablename from pg_tables where schemaname='deoen_life' loop
    execute format('alter table deoen_life.%I enable row level security',table_name);
  end loop;
end $$;
revoke all on all tables in schema deoen_life from public,anon,authenticated,service_role;

create function deoen_life.ensure_companion(actor uuid) returns void
language sql set search_path='' as $$
  insert into deoen_life.companions(user_id) values(actor) on conflict do nothing
$$;

create function deoen_life.progress(actor uuid) returns jsonb
language sql stable set search_path='' as $$
  with stats as (
    select p.*, c.lifetime_xp,
      (select max(l) from generate_series(1,p.cap) l
        where network_economy.threshold(l,p.base,p.step)<=c.lifetime_xp) level
    from deoen_life.companions c cross join deoen_life.progression p where c.user_id=actor
  )
  select jsonb_build_object('level',level,'lifetime_xp',lifetime_xp,
    'current_xp',lifetime_xp-network_economy.threshold(level,base,step),
    'next_xp',case when level<cap then base+(level-1)*step end) from stats
$$;

create function deoen_life.grant_xp(actor uuid, p_source text, p_reference uuid, p_xp integer)
returns boolean language plpgsql set search_path='' as $$
declare level_now integer;
begin
  if p_xp is null or p_xp<=0 or not exists(
    select from deoen_life.xp_sources s where s.id=p_source and p_xp<=s.max_xp
  ) then raise exception 'Invalid companion XP event'; end if;
  perform deoen_life.ensure_companion(actor);
  insert into deoen_life.xp_events(user_id,source,reference,xp)
    values(actor,p_source,p_reference,p_xp) on conflict do nothing;
  if not found then return false; end if;
  update deoen_life.companions set lifetime_xp=lifetime_xp+p_xp where user_id=actor;
  level_now := (deoen_life.progress(actor)->>'level')::integer;
  insert into deoen_life.unlocks(user_id,rule_id)
    select actor,r.id from deoen_life.unlock_rules r
    where r.min_level<=level_now and r.min_adventures<=(
      select count(*) from deoen_life.adventures a where a.user_id=actor and a.claimed_at is not null
    ) on conflict do nothing;
  return true;
end $$;

create function public.ingest_deoen_xp_v1(p_user uuid,p_source text,p_reference uuid,p_xp integer)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from deoen_life.xp_sources where id=p_source and externally_ingestible)
    then raise exception 'XP source is unavailable' using errcode='42501'; end if;
  perform deoen_life.ensure_companion(p_user);
  perform network_economy.lock_member(p_user);
  return deoen_life.grant_xp(p_user,p_source,p_reference,p_xp);
end $$;
revoke all on function public.ingest_deoen_xp_v1(uuid,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.ingest_deoen_xp_v1(uuid,text,uuid,integer) to service_role;

create function deoen_life.partner(a uuid,b uuid) returns boolean
language sql stable set search_path='' as $$
  select a<>b and network_feed.friends(a,b) and not network_feed.blocked(a,b)
$$;

create function deoen_life.state(actor uuid) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('id',c.id,'roaming',c.roaming,'personality',c.personality,
    'd2d_notifications',c.d2d_notifications,'discovery_announcements',c.discovery_announcements,
    'progress',deoen_life.progress(actor),'server_now',statement_timestamp(),
    'trip',(select jsonb_build_object('id',a.id,'ready_at',a.ready_at,'title',a.configuration->>'title',
      'phase',case when a.ready_at<=statement_timestamp() then 'returned' else 'away' end)
      from deoen_life.adventures a where a.user_id=actor and a.claimed_at is null),
    'unread',c.d2d_notifications and exists(select from deoen_life.messages m
      where m.recipient=actor and m.read_at is null and deoen_life.partner(actor,m.sender)),
    'unlocks',coalesce((select jsonb_agg(jsonb_build_object('id',u.rule_id,'kind',r.kind,'name',r.name)
      order by u.unlocked_at,u.rule_id) from deoen_life.unlocks u join deoen_life.unlock_rules r on r.id=u.rule_id
      where u.user_id=actor),'[]'))
  from deoen_life.companions c where c.user_id=actor
$$;

-- These small interactive queries favor predictable latency over JIT compilation.
create function public.deoen_state_v1() returns jsonb
language plpgsql security definer set search_path='' set jit=off as $$
declare actor uuid := network_economy.member();
begin
  perform deoen_life.ensure_companion(actor);
  return deoen_life.state(actor);
end $$;

create function public.deoen_preferences_v1(p_roaming boolean default null,p_d2d_notifications boolean default null,
  p_discovery_announcements boolean default null,p_personality text default null)
returns jsonb language plpgsql security definer set search_path='' set jit=off as $$
declare actor uuid := network_economy.member();
begin
  perform deoen_life.ensure_companion(actor);
  if p_personality is not null and p_personality<>'deadpan' and not exists(
    select from deoen_life.unlocks u join deoen_life.unlock_rules r on r.id=u.rule_id
    where u.user_id=actor and r.kind='personality' and r.id=p_personality
  ) then raise exception 'This personality is locked'; end if;
  update deoen_life.companions set roaming=coalesce(p_roaming,roaming),
    d2d_notifications=coalesce(p_d2d_notifications,d2d_notifications),
    discovery_announcements=coalesce(p_discovery_announcements,discovery_announcements),
    personality=coalesce(p_personality,personality) where user_id=actor;
  return deoen_life.state(actor);
end $$;

create function deoen_life.eligible_cosmetics(actor uuid,p_premise text)
returns table(product_id uuid,rarity text,name text)
language sql stable set search_path='' as $$
  select item.product_id,item.rarity,p.name from deoen_life.loot_pool pool
  join network_economy.items item using(product_id)
  join network_economy.degen_parts part using(product_id)
  join public.shop_products p on p.id=item.product_id
  where pool.premise_id=p_premise and p.game_key is null and item.published
    and item.acquisition='earned' and not item.placeholder
    and (p.stock_remaining is null or p.stock_remaining>0)
    and (item.available_from is null or item.available_from<=statement_timestamp())
    and (item.available_until is null or item.available_until>statement_timestamp())
    and (item.prerequisite is null or exists(select from public.player_inventory i
      where i.user_id=actor and i.product_id=item.prerequisite and i.quantity>0))
    and not exists(select from public.player_inventory i where i.user_id=actor and i.product_id=item.product_id)
$$;

create function public.deoen_offers_v1() returns jsonb
language plpgsql security definer set search_path='' set jit=off as $$
declare actor uuid := network_economy.member(); offer deoen_life.offers; selected jsonb; level_now integer;
begin
  perform deoen_life.ensure_companion(actor);
  perform network_economy.lock_member(actor);
  if exists(select from deoen_life.adventures where user_id=actor and claimed_at is null) then
    return jsonb_build_object('state',deoen_life.state(actor),'choices','[]'::jsonb);
  end if;
  select * into offer from deoen_life.offers where user_id=actor and valid_until>clock_timestamp();
  if not found then
    level_now := (deoen_life.progress(actor)->>'level')::integer;
    select jsonb_agg(to_jsonb(choice)) into selected from (
      select p.id,p.title,p.description,p.rarity,r.name rarity_name,r.color,p.duration_seconds,
        p.xp,p.coin_min,p.coin_max,
        p.coin_units>0 as coin_possible,
        exists(select from deoen_life.eligible_cosmetics(actor,p.id) e
          join deoen_life.cosmetic_rates rate using(rarity) where rate.units>0) as cosmetic_possible
      from deoen_life.premises p join network_economy.rarities r on r.id=p.rarity
      where p.enabled and p.min_level<=level_now order by random() limit 3
    ) choice;
    if coalesce(jsonb_array_length(selected),0)<>3 then raise exception 'Adventures are unavailable'; end if;
    insert into deoen_life.offers(user_id,choices,valid_until) values (actor,selected,clock_timestamp()+interval '30 minutes')
      on conflict(user_id) do update set id=excluded.id,choices=excluded.choices,valid_until=excluded.valid_until
      returning * into offer;
  end if;
  return jsonb_build_object('offer_id',offer.id,'choices',offer.choices,'state',deoen_life.state(actor));
end $$;

create function public.deoen_start_v1(p_offer uuid,p_choice text) returns jsonb
language plpgsql security definer set search_path='' set jit=off as $$
declare actor uuid := network_economy.member(); premise deoen_life.premises; rates jsonb; started timestamptz;
begin
  perform deoen_life.ensure_companion(actor);
  perform network_economy.lock_member(actor);
  perform network_economy.require_enabled();
  if not exists(select from network_economy.degen_loadouts where user_id=actor and active)
    then raise exception 'Equip a Workshop fit first'; end if;
  if exists(select from deoen_life.adventures where user_id=actor and claimed_at is null)
    then raise exception 'Your DeØen already has a trip'; end if;
  if not exists(select from deoen_life.offers o, jsonb_array_elements(o.choices) c
    where o.user_id=actor and o.id=p_offer and o.valid_until>clock_timestamp() and c->>'id'=p_choice)
    then raise exception 'These choices expired. Reopen Bad DecisiØns.'; end if;
  select * into premise from deoen_life.premises where id=p_choice and enabled
    and min_level<=(deoen_life.progress(actor)->>'level')::integer;
  if not found then raise exception 'This trip is unavailable'; end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.units,r.rarity),'[]') into rates
    from deoen_life.cosmetic_rates r where units>0;
  if (select sum((r->>'units')::bigint) from jsonb_array_elements(rates) r)>1000000000
    then raise exception 'Loot table is unavailable'; end if;
  started := clock_timestamp();
  insert into deoen_life.adventures(user_id,premise_id,configuration,started_at,ready_at)
    values(actor,premise.id,to_jsonb(premise)||jsonb_build_object('cosmetic_rates',rates),
      started,started+make_interval(secs=>premise.duration_seconds));
  delete from deoen_life.offers where user_id=actor;
  return deoen_life.state(actor);
end $$;

create function deoen_life.roll() returns integer
language plpgsql volatile set search_path='' as $$
declare bytes bytea; draw bigint;
begin
  loop
    bytes := extensions.gen_random_bytes(4);
    draw := get_byte(bytes,0)::bigint*16777216 + get_byte(bytes,1)*65536 + get_byte(bytes,2)*256 + get_byte(bytes,3);
    exit when draw<4000000000;
  end loop;
  return (draw % 1000000000)::integer;
end $$;

create function deoen_life.cosmetic_tier(rates jsonb,roll integer) returns jsonb
language sql immutable strict set search_path='' as $$
  select tier from (
    select tier, sum((tier->>'units')::bigint) over(order by seq) as upper_bound
    from jsonb_array_elements(rates) with ordinality as v(tier,seq)
  ) tiers where roll<upper_bound order by upper_bound limit 1
$$;

create function deoen_life.seed_order(seed uuid, part text, candidate text) returns text
language sql immutable strict set search_path='' as $$
  select md5(seed::text||':'||part||':'||candidate)
$$;

create function deoen_life.story_beat(seed uuid,p_kind text,tag text,p_voice text,p_rarity text,p_attempt integer)
returns deoen_life.beats language sql stable set search_path='' as $$
  select b from deoen_life.beats b where b.kind=p_kind
    and (cardinality(b.tags)=0 or tag=any(b.tags))
    and (b.voice is null or b.voice=p_voice) and (b.rarity is null or b.rarity=p_rarity)
  order by deoen_life.seed_order(seed,p_kind||p_attempt,b.id) limit 1
$$;

create function deoen_life.story(trip deoen_life.adventures, p_coin integer, p_cosmetic text)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  tag text := trip.configuration->>'tag'; tier text := trip.configuration->>'rarity';
  voice text; site deoen_life.locations; contact deoen_life.characters; partner deoen_life.characters;
  encounter deoen_life.beats; problem deoen_life.beats; twist deoen_life.beats; excuse deoen_life.beats;
  ending deoen_life.beats; aftermath deoen_life.beats; callback deoen_life.beats;
  story_signature text; prior integer; affinity integer; previous_place text; previous_event text; paragraphs text[];
begin
  select personality into voice from deoen_life.companions where user_id=trip.user_id;
  for attempt in 0..31 loop
    select l.* into strict site from deoen_life.locations l where tag=any(l.tags)
      order by deoen_life.seed_order(trip.seed,'location'||attempt,l.id) limit 1;
    select c.* into strict contact from deoen_life.characters c where tag=any(c.tags)
      and (cardinality(c.locations)=0 or site.id=any(c.locations))
      order by deoen_life.seed_order(trip.seed,'contact'||attempt,c.id) limit 1;
    select c.* into strict partner from deoen_life.characters c where c.id<>contact.id and tag=any(c.tags)
      and (cardinality(c.locations)=0 or site.id=any(c.locations))
      order by deoen_life.seed_order(trip.seed,'accomplice'||attempt,c.id) limit 1;
    encounter := deoen_life.story_beat(trip.seed,'encounter',tag,voice,tier,attempt);
    problem := deoen_life.story_beat(trip.seed,'complication',tag,voice,tier,attempt);
    twist := deoen_life.story_beat(trip.seed,'twist',tag,voice,tier,attempt);
    excuse := deoen_life.story_beat(trip.seed,'excuse',tag,voice,tier,attempt);
    ending := deoen_life.story_beat(trip.seed,'outcome',tag,voice,tier,attempt);
    aftermath := deoen_life.story_beat(trip.seed,'aftermath',tag,voice,tier,attempt);
    story_signature := concat_ws(':',trip.premise_id,site.id,contact.id,partner.id,encounter.id,problem.id,twist.id,excuse.id,ending.id,aftermath.id);
    exit when not exists(select from (
      select a.signature from deoen_life.adventures a where a.user_id=trip.user_id and a.claimed_at is not null
      order by a.ready_at desc,a.id desc limit 50
    ) recent where recent.signature=story_signature);
  end loop;
  select r.visits,r.affinity into prior,affinity from deoen_life.relationships r
    where r.user_id=trip.user_id and r.character_id=contact.id;
  if prior>0 then
    select l.name,b.callback_text into previous_place,previous_event
    from deoen_life.encounters e join deoen_life.adventures a on a.id=e.adventure_id
      join deoen_life.locations l on l.id=e.location_id join deoen_life.beats b on b.id=e.event_id
      where a.user_id=trip.user_id and e.character_id=contact.id order by a.ready_at desc,a.id desc limit 1;
    callback := deoen_life.story_beat(trip.seed,'callback',tag,voice,tier,0);
  end if;
  paragraphs := array[
    format('I went to %s to %s. %s was there, looking %s. %s',
      site.name,trip.configuration->>'objective',contact.name,contact.personality,encounter.text),
    format('%s offered to back me up. %s %s %s',partner.name,problem.text,twist.text,excuse.text),
    format('%s %s',ending.text,aftermath.text)
  ];
  if prior>0 then
    paragraphs := array_append(paragraphs,format('%s remembered me from %s. %s %s',contact.name,previous_place,
      case when affinity>1 then 'We’re apparently friends now.' when affinity< -1 then 'The grudge is mutual.' else 'We have an understanding.' end,
      coalesce(previous_event,callback.text)));
  end if;
  if p_cosmetic is not null then
    paragraphs := array_append(paragraphs,format('I came home with %s. It’s staying with me.',p_cosmetic));
  elsif p_coin>0 then
    paragraphs := array_append(paragraphs,format('Found %s CØIN on my way out. It’s called a consultation fee.',p_coin));
  else
    paragraphs := array_append(paragraphs,'I got paid in perspective. That doesn’t spend.');
  end if;
  return jsonb_build_object('version',1,'paragraphs',paragraphs,'signature',story_signature,'location',site.id,
    'location_name',site.name,'event_id',encounter.id,'contact',contact.id,'contact_name',contact.name,
    'accomplice',partner.id,'accomplice_name',partner.name,'affinity',ending.relationship_delta);
end $$;

create function public.deoen_claim_v1(p_adventure uuid) returns jsonb
language plpgsql security definer set search_path='' set jit=off as $$
declare actor uuid := network_economy.member(); trip deoen_life.adventures; story jsonb; final_report jsonb;
  coin integer:=0; coin_width integer; draw integer; tier jsonb; product uuid; cosmetic text;
  ledger uuid; discovery uuid; xp integer; relation record;
begin
  perform deoen_life.ensure_companion(actor);
  perform network_economy.lock_member(actor);
  select * into trip from deoen_life.adventures where id=p_adventure and user_id=actor for update;
  if not found then raise exception 'This trip is unavailable' using errcode='P0002'; end if;
  if trip.claimed_at is not null then return trip.report; end if;
  if clock_timestamp()<trip.ready_at then raise exception 'Your DeØen is still out'; end if;
  perform network_economy.require_enabled();

  xp := (trip.configuration->>'xp')::integer;
  if deoen_life.roll()<(trip.configuration->>'coin_units')::integer then
    coin_width := (trip.configuration->>'coin_max')::integer-(trip.configuration->>'coin_min')::integer+1;
    loop
      draw := deoen_life.roll();
      exit when draw<1000000000-(1000000000%coin_width);
    end loop;
    coin := (trip.configuration->>'coin_min')::integer+draw%coin_width;
  end if;
  tier := deoen_life.cosmetic_tier(trip.configuration->'cosmetic_rates',deoen_life.roll());
  if tier is not null then
    select e.product_id,e.name into product,cosmetic from deoen_life.eligible_cosmetics(actor,trip.premise_id) e
      where e.rarity=tier->>'rarity' order by deoen_life.seed_order(trip.seed,'loot',e.product_id::text) limit 1;
  end if;
  if product is not null then
    -- Serialize limited stock with other claimants and with catalog writes.
    perform from public.shop_products where id=product for update;
    perform from network_economy.items item where item.product_id=product for share;
    if exists(select from deoen_life.eligible_cosmetics(actor,trip.premise_id) e
      where e.product_id=product and e.rarity=tier->>'rarity') then
      update public.shop_products set stock_remaining=stock_remaining-1 where id=product and stock_remaining is not null;
    else
      product := null;
      cosmetic := null;
    end if;
  end if;
  ledger := network_economy.coin(actor,coin,'deoen-adventure',trip.id,'DeØen adventure recovery');
  if product is not null then
    perform network_economy.grant_item(actor,product,'deoen-adventure',trip.id);
    insert into deoen_life.discoveries(adventure_id,discoverer,deoen_id,product_id,rarity)
      select trip.id,actor,c.id,product,tier->>'rarity' from deoen_life.companions c where c.user_id=actor
      returning id into discovery;
    if (tier->>'qualifies_for_announcement')::boolean and
      (select discovery_announcements from deoen_life.companions where user_id=actor) then
      insert into deoen_life.discovery_events(discovery_id) values(discovery);
    end if;
  end if;
  story := deoen_life.story(trip,coin,cosmetic);
  final_report := jsonb_build_object('id',trip.id,'title',trip.configuration->>'title','ready_at',trip.ready_at,
    'rarity',trip.configuration->>'rarity','story',story->'paragraphs','location',story->>'location_name',
    'associates',jsonb_build_array(story->>'contact_name',story->>'accomplice_name'),
    'coin',coin,'xp',xp,'cosmetic',cosmetic,'product_id',product,'discovery_id',discovery);
  update deoen_life.adventures set claimed_at=clock_timestamp(), report=final_report, signature=story->>'signature'
    where id=trip.id;
  insert into deoen_life.settlements(adventure_id,coin,wallet_entry,xp,product_id) values(trip.id,coin,ledger,xp,product);
  for relation in select * from (values
    (story->>'contact','contact',(story->>'affinity')::integer),
    (story->>'accomplice','accomplice',1)
  ) v(character_id,role,delta) loop
    insert into deoen_life.encounters values(trip.id,relation.character_id,story->>'location',story->>'event_id',
      relation.role,relation.delta);
    insert into deoen_life.relationships as r values(actor,relation.character_id,relation.delta,1,trip.ready_at)
      on conflict(user_id,character_id) do update set affinity=greatest(-10,least(10,r.affinity+excluded.affinity)),
        visits=r.visits+1,last_seen=excluded.last_seen;
  end loop;
  perform deoen_life.grant_xp(actor,'adventure',trip.id,xp);
  return final_report;
end $$;

create function public.deoen_journal_v1(p_before_at timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' set jit=off as $$
declare actor uuid := network_economy.member();
begin
  perform deoen_life.ensure_companion(actor);
  if (p_before_at is null)<>(p_before_id is null) then raise exception 'Invalid journal cursor'; end if;
  return jsonb_build_object('progress',deoen_life.progress(actor),
    'entries',coalesce((select jsonb_agg(a.report order by a.ready_at desc,a.id desc) from (
      select id,report,ready_at from deoen_life.adventures where user_id=actor and claimed_at is not null
        and (p_before_at is null or (ready_at,id)<(p_before_at,p_before_id))
      order by ready_at desc,id desc limit 20
    ) a),'[]'),
    'totals',(select jsonb_build_object('coin',coalesce(sum(s.coin),0),'cosmetics',count(s.product_id),'trips',count(*))
      from deoen_life.adventures a join deoen_life.settlements s on s.adventure_id=a.id where a.user_id=actor),
    'delivery_totals',jsonb_build_object(
      'sent',(select count(*) from deoen_life.messages where sender=actor),
      'received',(select count(*) from deoen_life.messages where recipient=actor)),
    'associates',coalesce((select jsonb_agg(to_jsonb(n) order by visits desc,name) from (
      select c.name,r.visits,r.last_seen,case when r.affinity>1 then 'friend'
        when r.affinity< -1 then 'rival' else 'acquaintance' end relationship
      from deoen_life.relationships r join deoen_life.characters c on c.id=r.character_id
      where r.user_id=actor order by visits desc,c.name limit 30
    ) n),'[]'));
end $$;

create function public.deoen_share_v1(p_adventure uuid,p_audience text) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid := network_economy.member(); trip deoen_life.adventures; entry uuid; body text;
begin
  perform deoen_life.ensure_companion(actor);
  if p_audience is null or p_audience not in ('friends','network') then raise exception 'Choose an audience'; end if;
  perform network_economy.lock_member(actor);
  select * into trip from deoen_life.adventures where id=p_adventure and user_id=actor and claimed_at is not null for update;
  if not found then raise exception 'This report is unavailable' using errcode='P0002'; end if;
  if trip.shared_entry is not null then return trip.shared_entry; end if;
  if not exists(select from deoen_life.unlocks u where u.user_id=actor and u.rule_id='friends-share')
    then raise exception 'Story sharing is locked'; end if;
  select (trip.report->>'title')||E'\n\n'||string_agg(line,E'\n\n' order by n) into body
    from jsonb_array_elements_text(trip.report->'story') with ordinality v(line,n);
  entry := public.publish_feed_entry_v1(left(body,2000),p_audience,null);
  update deoen_life.adventures set shared_entry=entry where id=trip.id;
  return entry;
end $$;

-- Service-only outbox reads recheck current opt-in before exposing a discovery.
create function public.deoen_discovery_outbox_v1() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(event) order by event.discovered_at,event.id),'[]') from (
    select d.* from deoen_life.discovery_events e join deoen_life.discoveries d on d.id=e.discovery_id
    join deoen_life.companions c on c.user_id=d.discoverer and c.discovery_announcements
    where e.published_at is null order by d.discovered_at,d.id limit 100
  ) event
$$;

create function public.deoen_publish_discovery_v1(p_discovery uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare event deoen_life.discovery_events; settings deoen_life.announcements;
begin
  select * into settings from deoen_life.announcements where enabled;
  if not found then return null; end if;
  select e.* into event from deoen_life.discovery_events e
    join deoen_life.discoveries d on d.id=e.discovery_id
    join deoen_life.companions c on c.user_id=d.discoverer and c.discovery_announcements
    where e.discovery_id=p_discovery for update of e for share of c;
  if not found then return null; end if;
  if event.published_at is null then
    insert into public.network_announcements(id,title,body) values(p_discovery,settings.title,settings.body);
    update deoen_life.discovery_events set published_at=now() where discovery_id=p_discovery;
  end if;
  return p_discovery;
end $$;
revoke all on function public.deoen_discovery_outbox_v1(), public.deoen_publish_discovery_v1(uuid) from public,anon,authenticated;
grant execute on function public.deoen_discovery_outbox_v1(), public.deoen_publish_discovery_v1(uuid) to service_role;

create function public.deoen_d2d_v1(p_before_at timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := network_economy.member();
begin
  if (p_before_at is null)<>(p_before_id is null) then raise exception 'Invalid inbox cursor'; end if;
  return jsonb_build_object(
    'friends',coalesce((select jsonb_agg(to_jsonb(f) order by f.display_name,f.player_id) from (
      select p.player_id,p.display_name,p.username from public.friendships f join public.profiles p
        on p.id=case when f.requester=actor then f.addressee else f.requester end
      where f.status='accepted' and (f.requester=actor or f.addressee=actor) and not network_feed.blocked(actor,p.id)
    ) f),'[]'),
    'inbox',coalesce((select jsonb_agg(to_jsonb(m) order by m.delivered_at desc,m.id desc) from (
      select m.id,p.player_id,p.display_name,p.username,m.body,m.reply_to,m.delivered_at,m.read_at
        from deoen_life.messages m join public.profiles p on p.id=m.sender
      where m.recipient=actor and deoen_life.partner(actor,m.sender)
        and (p_before_at is null or (m.delivered_at,m.id)<(p_before_at,p_before_id))
      order by m.delivered_at desc,m.id desc limit 30
    ) m),'[]'));
end $$;

create function public.deoen_send_v1(p_player_id text,p_message text,p_request uuid,p_reply_to uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid := network_economy.member(); target uuid; sent deoen_life.messages; friendship uuid;
begin
  perform deoen_life.ensure_companion(actor);
  if p_request is null or p_message is null or char_length(btrim(p_message)) not between 1 and 500
    then raise exception 'Write a message of 1–500 characters'; end if;
  perform pg_advisory_xact_lock(hashtextextended('deoen-d2d:'||actor::text,0));
  select id into target from public.profiles where player_id=upper(btrim(p_player_id));
  select f.id into friendship from public.friendships f where f.status='accepted'
    and ((f.requester=actor and f.addressee=target) or (f.addressee=actor and f.requester=target))
    for share;
  if not found or network_feed.blocked(actor,target)
    then raise exception 'Messaging is unavailable for this player' using errcode='42501'; end if;
  select * into sent from deoen_life.messages where sender=actor and request_id=p_request;
  if found then
    if sent.recipient=target and sent.body=p_message and sent.reply_to is not distinct from p_reply_to then return sent.id; end if;
    raise exception 'This message request has already been used';
  end if;
  if p_reply_to is not null and not exists(select from deoen_life.messages
    where id=p_reply_to and sender=target and recipient=actor)
    then raise exception 'This message is unavailable'; end if;
  if (select count(*) from deoen_life.messages where sender=actor and delivered_at>now()-interval '1 minute')>=5
    or (select count(*) from deoen_life.messages where sender=actor and delivered_at>now()-interval '1 day')>=100
    then raise exception 'Give your DeØen a break before sending another message'; end if;
  insert into deoen_life.messages(sender,recipient,request_id,reply_to,body)
    values(actor,target,p_request,p_reply_to,p_message) returning * into sent;
  return sent.id;
end $$;

create function public.deoen_read_message_v1(p_id uuid) returns timestamptz
language plpgsql security definer set search_path='' as $$
declare actor uuid := network_economy.member(); seen timestamptz;
begin
  update deoen_life.messages set read_at=coalesce(read_at,now())
    where id=p_id and recipient=actor and deoen_life.partner(actor,sender) returning read_at into seen;
  if not found then raise exception 'This message is unavailable' using errcode='P0002'; end if;
  return seen;
end $$;

create function public.deoen_report_message_v1(p_id uuid,p_category text) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid := network_economy.member(); message deoen_life.messages; sender_id text;
begin
  perform pg_advisory_xact_lock(hashtextextended('deoen-d2d-report:'||actor::text,0));
  select * into message from deoen_life.messages where id=p_id and recipient=actor;
  if not found then raise exception 'This message is unavailable' using errcode='P0002'; end if;
  select player_id into sender_id from public.profiles where id=message.sender;
  return public.submit_player_report(sender_id,p_category,'D2D '||message.id||E'\n'||message.body);
end $$;

revoke all on all functions in schema deoen_life from public,anon,authenticated,service_role;

do $$
declare endpoint regprocedure;
begin
  foreach endpoint in array array[
    'public.deoen_state_v1()','public.deoen_preferences_v1(boolean,boolean,boolean,text)',
    'public.deoen_offers_v1()','public.deoen_start_v1(uuid,text)','public.deoen_claim_v1(uuid)',
    'public.deoen_journal_v1(timestamptz,uuid)','public.deoen_share_v1(uuid,text)',
    'public.deoen_d2d_v1(timestamptz,uuid)','public.deoen_send_v1(text,text,uuid,uuid)',
    'public.deoen_read_message_v1(uuid)','public.deoen_report_message_v1(uuid,text)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',endpoint);
    execute format('grant execute on function %s to authenticated',endpoint);
  end loop;
end $$;

insert into deoen_life.premises
  (id,title,description,objective,tag,rarity,min_level,duration_seconds,xp,coin_min,coin_max,coin_units)
values
  ('sandwich','Grand Theft Sandwich','Officer Keith left lunch unattended. This is between him and the sandwich now.','determine whether an unattended sandwich counts as public property','civic','common',1,180,25,20,30,625000000),
  ('magician','Start Beef with a Magician','A man in a cape owes the neighborhood an explanation.','demand a refund for a disappearing act that included my wallet','stage','common',1,240,30,20,30,550000000),
  ('karaoke','Get Banned from Karaoke','They asked for a crowd-pleaser. Your DeØen heard a challenge.','sing the hold music to a customer service line in its original key','stage','common',1,180,25,20,30,600000000),
  ('mayor','Accidentally Become Mayor','Somebody checked the wrong box on a ballot. Meet your new problem.','ask whether the ceremonial sash comes in one size fits most','civic','rare',1,360,45,20,30,700000000),
  ('funeral','Attend the Wrong Funeral','The obituary just said “Dave.” This feels like a city planning issue.','check whether the late Dave was the Dave who still had my leaf blower','civic','common',1,240,30,20,30,650000000),
  ('hoa','Get Emotional at an HOA Meeting','The decorative gravel has violated several people’s understanding of the law.','submit a grievance about somebody else’s decorative gravel','civic','common',1,210,28,20,30,600000000),
  ('pyramid','Infiltrate a Pyramid Scheme','The complimentary coffee was already a red flag.','find out why a networking seminar sold three different kinds of pyramid-shaped soap','sales','rare',1,420,50,20,30,750000000),
  ('cult','Get Adopted by a Cult','Technically it has a newsletter and excellent snacks.','ask the local candle club whether its adoption ceremony was legally binding','sales','legendary',2,600,60,20,30,750000000),
  ('gala','Crash the Annual Napkin Gala','Black tie. White linens. Somebody’s going home in a paper crown.','return a napkin award I’d accepted under a fake job title','stage','legendary',2,540,55,20,30,725000000);

insert into deoen_life.locations values
  ('annex','the municipal break-room annex',array['civic']),
  ('station','Keith’s community outreach tent',array['civic']),
  ('lodge','the Rotary basement',array['civic','sales']),
  ('playhouse','No Refunds Playhouse',array['stage']),
  ('supper','the Old Fluorescent Supper Club',array['stage','sales']),
  ('strip-mall','the former carpet outlet',array['stage','sales']),
  ('incubator','the city’s one-table business incubator',array['civic','sales']);

insert into deoen_life.characters values
  ('keith','Officer Keith','like he’d clocked out emotionally',array['civic','stage'],'{}'),
  ('dot','Dot from the Annex','furious but professionally laminated',array['civic'],'{}'),
  ('moth','Moth the Usher','concerned about the fire exits',array['stage','civic'],'{}'),
  ('venn','Venn Diagram','like everything was part of the act',array['stage','sales'],'{}'),
  ('barb','Barb from Receivables','ready to bill someone for the silence',array['sales','civic'],'{}'),
  ('percy','Percy from Membership','beautifully overdressed for a folding chair',array['sales','stage'],'{}'),
  ('mo','Mo Two Sugars','three coffees past reasonable',array['civic','sales','stage'],'{}'),
  ('jen','Jen With the Clipboard','genuinely thrilled to count something',array['civic','stage','sales'],'{}'),
  ('reggie','Reggie from Facilities','ready to lock the door and go home',array['civic','stage','sales'],'{lodge,supper,annex}');

insert into deoen_life.beats(id,kind,tags,text,relationship_delta) values
  ('placard','encounter','{}','There was a reserved sign on my seat. It said “OTHER.”',0),
  ('coffee','encounter','{}','A stranger handed me a decaf and said, “You look like you’ve had enough.”',0),
  ('council','encounter','{civic}','The public comment timer was already counting down. Nobody had told it I wasn’t speaking.',0),
  ('sheet','encounter','{sales}','The sign-in sheet had a column marked “financial dreams.” Mine said “lunch.”',0),
  ('lights','encounter','{stage}','They put a spotlight on the wrong person. For about ten seconds, that was a genuine medical concern.',0),
  ('agenda','encounter','{}','Someone put me on the agenda under New Business. I preferred the implication that there’d been old business.',0),
  ('minutes','complication','{}','Somebody started taking minutes. That meant my first sentence was already a matter of record.',0),
  ('sponsor','complication','{}','They assumed I’d sponsored the event because my handwriting was on a piece of tape.',0),
  ('quorum','complication','{civic}','We suddenly had a quorum. Nobody at the table would admit to knowing what that meant.',0),
  ('coupon','complication','{sales}','My name tag got stuck to a display coupon. The room began referring to me as “Thirty Percent Off.”',0),
  ('understudy','complication','{stage}','The understudy assumed I was their understudy. We both kept looking for an adult.',0),
  ('forms','complication','{}','I was handed one half of a form marked “Keep This Half.” Naturally, they wanted it back.',0),
  ('drill','twist','{}','Then somebody admitted the actual guest of honor had been held up at the dentist.',0),
  ('keys','twist','{}','It turned out the only person with the authority to end this was also looking for a ride home.',0),
  ('open','twist','{civic}','Turns out the larger room next door was empty. The chairs just couldn’t fit through the little door.',0),
  ('parent','twist','{sales}','The people selling things were also waiting for someone to explain what they’d bought.',0),
  ('loose','twist','{stage}','The dramatic pause was actually a loose cable. By then the room had formed an opinion about it.',0),
  ('receipt','twist','{}','Halfway through, somebody found the original paperwork underneath the coffee urn.',0),
  ('voluntary','excuse','{}','For the record, I thought participation was voluntary.',0),
  ('training','excuse','{}','I told them I was auditing the evening for a course I’d made up in the parking lot.',0),
  ('notes','excuse','{}','I blamed an unfortunate overlap between confidence and my inability to read the room.',0),
  ('free','excuse','{}','I maintain that “free refreshments” implies a certain degree of legal immunity.',0),
  ('backwards','excuse','{}','I’d put the name tag on backward. This seemed like enough of a defense to me.',0),
  ('snack','outcome','{}','We finally split the last packet of crackers. There are treaties with less ceremony.',1),
  ('thanks','outcome','{}','I wrote a thank-you note on a receipt. They put it on the fridge with a magnet from a funeral home.',1),
  ('quiz','outcome','{}','By the time I left, we’d agreed everyone involved would get equal blame and unequal amounts of cake.',0),
  ('ban','outcome','{}','They added a new rule, underlined it, and left enough room at the bottom to add my picture.',-1),
  ('hall','outcome','{}','I took the blame for the whole thing. Somehow that made it harder to get my coat back.',-1),
  ('parking','outcome','{}','We declared a recess in the parking lot. Everybody quietly decided to stay there.',0),
  ('same-chair','callback','{}','There was a brief argument about who owed whom a chair.',0),
  ('little-nod','callback','{}','There was a little nod. It carried the weight of an entire incident report.',0),
  ('invoice','callback','{}','Apparently we both kept the receipt.',0),
  ('no-regrets','aftermath','{}','Regrets: allegedly none.',0),
  ('upstairs','aftermath','{}','Emotionally I’m still halfway up the exit stairs.',0),
  ('mail','aftermath','{}','I’d like all further feelings forwarded to a PO box.',0),
  ('tea','aftermath','{}','I need a minute, a mug of tea, and a new definition of “fine.”',0);

insert into deoen_life.beats(id,kind,voice,text) values
  ('chest','aftermath','bold','If they put that on a plaque, I want my full title on it.'),
  ('feelings','aftermath','soft','I think I’m embarrassed because I actually wanted them to like me.'),
  ('administrative','aftermath','deadpan','I filed the entire feeling under Administrative Error.');

insert into deoen_life.beats(id,kind,rarity,text) values
  ('witnessed','twist','legendary','Three different witnesses independently asked me to never describe what they’d just seen.');

update deoen_life.beats set callback_text='We agreed to keep the RESERVED sign off my chair this time.' where id='placard';
update deoen_life.beats set callback_text='They remembered the decaf. They brought me a glass of water instead.' where id='coffee';
update deoen_life.beats set callback_text='They promised they’d leave me off the agenda this time.' where id='agenda';
