-- Public discovery is independent of the game enum and identity adapter lifecycle.
create table public.network_destinations (
  slug text primary key check (slug ~ '^[a-z][a-z0-9-]{1,47}$'),
  game_key public.game_key unique references public.games(key),
  name text not null check (char_length(btrim(name)) between 1 and 64),
  category text not null check (char_length(btrim(category)) between 1 and 48),
  description text not null check (char_length(btrim(description)) between 1 and 300),
  cover_url text check (cover_url ~ '^https://[^[:space:]]+$'),
  sort_order integer not null default 100,
  availability_override text not null default 'automatic'
    check (availability_override in ('automatic','maintenance','private','disabled'))
);

insert into public.network_destinations (slug, game_key, name, category, description, sort_order)
values
  ('shyst','shyst','SHYST','Competitive arcade','Compete in original multiplayer arcade games and tournaments.',10),
  ('poker','poker','CRASHOUT POKER','Card room','An independent poker room with its own tables and player accounts.',20),
  ('realms','realms','REALMS','Collectible card game','Build a deck, discover factions, and fight for the board.',30),
  ('rituals','rituals','RITUALS','Games and experiences','A destination for ritual-based games and experiences.',40),
  ('degen','degen','DEGEN','Independent games','A standalone gaming destination in the CRASHØUT network.',50),
  ('guest-list',null,'CRASHØUT GUEST ŁIST','Fighting game','A competitive fighting game with its own roster and challenges.',60),
  ('mmo','mmo','MMO','Online world','A planned multiplayer world.',70);

alter table public.network_destinations enable row level security;
revoke all on public.network_destinations from public, anon, authenticated;
grant select on public.network_destinations to anon, authenticated;
create policy catalog_read on public.network_destinations for select to anon, authenticated using (true);
create policy oauth_id_token_audience_guard on public.network_destinations as restrictive for all to anon, authenticated
  using (public.data_api_token_audience_allowed()) with check (public.data_api_token_audience_allowed());

create view public.network_destination_catalog_v1 with (security_invoker = true) as
with catalog as (
  select d.*, coalesce(i.integration_state,'unconfigured') as integration_state,
         case
           when d.availability_override <> 'automatic' then d.availability_override
           when i.integration_state in ('maintenance','disabled') then i.integration_state
           when i.enabled and i.integration_state = 'ready'
             and i.launch_url ~ '^https://[^[:space:]]+$' then 'available'
           else 'coming_soon'
         end as availability,
         i.launch_url
  from public.network_destinations d
  left join public.destination_integrations i on i.game_key = d.game_key
)
select slug, game_key, name, category, description, cover_url, sort_order,
       availability_override, integration_state, availability,
       case when availability = 'available' then launch_url end as launch_url
from catalog;

revoke all on public.network_destination_catalog_v1 from public, anon, authenticated;
grant select on public.network_destination_catalog_v1 to anon, authenticated;

create table public.network_destination_visits (
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null references public.network_destinations(slug),
  launch_count bigint not null default 1 check (launch_count > 0),
  last_launched_at timestamptz not null default now(),
  primary key (user_id, slug)
);
create index network_destination_visits_recent_idx on public.network_destination_visits(user_id,last_launched_at desc);
create index network_destination_visits_slug_idx on public.network_destination_visits(slug);
alter table public.network_destination_visits enable row level security;
revoke all on public.network_destination_visits from public, anon, authenticated;
grant select on public.network_destination_visits to authenticated;
create policy player_visits_read on public.network_destination_visits for select to authenticated
  using (user_id = (select auth.uid()));
create policy oauth_id_token_audience_guard on public.network_destination_visits as restrictive for all to anon, authenticated
  using (public.data_api_token_audience_allowed()) with check (public.data_api_token_audience_allowed());

create function public.launch_network_destination_v1(p_slug text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  destination_url text;
begin
  if actor is null or public.data_api_token_audience_allowed() is not true then
    raise exception 'Sign in to record a destination launch' using errcode = '42501';
  end if;

  select c.launch_url into destination_url from public.network_destination_catalog_v1 c where c.slug = p_slug;
  if destination_url is null then
    raise exception 'This destination is currently unavailable' using errcode = 'P0002';
  end if;

  insert into public.network_destination_visits as v (user_id, slug)
  values (actor, p_slug)
  on conflict (user_id,slug) do update
    set launch_count = v.launch_count + 1, last_launched_at = greatest(v.last_launched_at, excluded.last_launched_at);

  return destination_url;
end;
$$;

create table public.network_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  body text not null check (char_length(btrim(body)) between 1 and 3000),
  published_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
create index network_announcements_published_idx on public.network_announcements(published_at desc) where withdrawn_at is null;
alter table public.network_announcements enable row level security;
revoke all on public.network_announcements from public, anon, authenticated;
grant select on public.network_announcements to anon, authenticated;
create policy published_announcements_read on public.network_announcements for select to anon, authenticated
  using (withdrawn_at is null);
create policy oauth_id_token_audience_guard on public.network_announcements as restrictive for all to anon, authenticated
  using (public.data_api_token_audience_allowed()) with check (public.data_api_token_audience_allowed());

create function public.admin_set_destination_availability_v1(p_slug text, p_override text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.data_api_token_audience_allowed() is not true or not public.is_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  update public.network_destinations set availability_override = p_override
  where slug = p_slug and availability_override is distinct from p_override;
  if found then
    insert into public.audit_log(actor, action, target_type, target_id, metadata)
    values (auth.uid(), 'destination_availability_changed', 'destination', p_slug, jsonb_build_object('override',p_override));
  elsif not exists (select 1 from public.network_destinations where slug = p_slug) then
    raise exception 'Unknown destination' using errcode = 'P0002';
  end if;
end;
$$;

create function public.admin_publish_announcement_v1(p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare announcement_id uuid;
begin
  if public.data_api_token_audience_allowed() is not true or not public.is_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  insert into public.network_announcements(title,body) values (btrim(p_title),btrim(p_body))
  returning id into announcement_id;
  insert into public.audit_log(actor,action,target_type,target_id)
  values (auth.uid(),'announcement_published','announcement',announcement_id::text);
  return announcement_id;
end;
$$;

create function public.admin_withdraw_announcement_v1(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.data_api_token_audience_allowed() is not true or not public.is_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  update public.network_announcements set withdrawn_at = now() where id = p_id and withdrawn_at is null;
  if found then
    insert into public.audit_log(actor,action,target_type,target_id)
    values (auth.uid(),'announcement_withdrawn','announcement',p_id::text);
  end if;
end;
$$;

revoke all on function public.launch_network_destination_v1(text),
  public.admin_set_destination_availability_v1(text,text),
  public.admin_publish_announcement_v1(text,text), public.admin_withdraw_announcement_v1(uuid)
from public, anon, authenticated;
grant execute on function public.launch_network_destination_v1(text),
  public.admin_set_destination_availability_v1(text,text),
  public.admin_publish_announcement_v1(text,text), public.admin_withdraw_announcement_v1(uuid)
to authenticated;
