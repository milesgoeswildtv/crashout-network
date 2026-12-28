-- Public presentation lives on the existing registry. Keep destination keys and integration records
-- stable for gameplay adapters, progression, challenges, linked accounts and historical purchases.
alter table public.network_destinations
  drop constraint network_destinations_cover_url_check,
  add constraint network_destinations_cover_url_check
    check (cover_url ~ '^(https://[^[:space:]]+|/art/[a-zA-Z0-9/_.-]+)$'),
  add column public_slug text unique check (public_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  add column hero_url text check (hero_url ~ '^(https://[^[:space:]]+|/art/[a-zA-Z0-9/_.-]+)$'),
  add column foreground_url text check (foreground_url ~ '^(https://[^[:space:]]+|/art/[a-zA-Z0-9/_.-]+)$'),
  add column wordmark_url text check (wordmark_url ~ '^(https://[^[:space:]]+|/art/[a-zA-Z0-9/_.-]+)$'),
  add column accent text check (accent ~ '^#[0-9A-Fa-f]{6}$'),
  add column artwork_theme text check (artwork_theme in ('horror','noir','arcade')),
  add column release_stage text not null default 'live' check (release_stage in ('live','playtest','coming_soon')),
  add column exchange_visible boolean not null default false,
  add column featured boolean not null default false;

update public.network_destinations set listed = false where slug = 'guest-list';

update public.network_destinations set
  name = 'DEGEN KILLERS CLUB', public_slug = 'degen-killers-club', sort_order = 10,
  category = 'Asymmetrical multiplayer horror',
  description = 'Six seats. One hidden killer. Investigate Full Tilt Headquarters in the LØCKDØWN playtest.',
  standalone_launch_url = 'https://degenkillersclub.com/realtime/', website_network_sign_in = true,
  cover_url = '/art/the-o/dkc-cover.webp', hero_url = '/art/the-o/dkc-hero.webp',
  artwork_theme = 'horror', accent = '#ff856b', release_stage = 'playtest',
  exchange_visible = true, featured = true
where slug = 'killer-among-us';

update public.network_destinations set
  name = 'FØLDED', public_slug = 'folded', sort_order = 20,
  category = 'Multiplayer poker',
  description = 'Take a seat in the Black Glass club for play-chip Texas Hold’em.',
  standalone_launch_url = 'https://foldedpoker.com/', website_network_sign_in = true,
  cover_url = '/art/the-o/folded-room.webp', hero_url = '/art/the-o/folded-room.webp',
  foreground_url = '/art/the-o/folded-table.webp',
  artwork_theme = 'noir', accent = '#efc791', release_stage = 'live',
  exchange_visible = true
where slug = 'poker';

update public.network_destinations set
  name = 'SabØtage', public_slug = 'sabotage', sort_order = 30,
  category = 'Competitive multiplayer arcade and tournaments',
  description = 'Head-to-head, free-for-all and team formats in an underground arcade built for competition.',
  cover_url = '/art/the-o/sabotage-cover.webp', hero_url = '/art/the-o/sabotage-hero.webp',
  artwork_theme = 'arcade', accent = '#b8a6ff', release_stage = 'coming_soon'
where slug = 'shyst';

create or replace view public.network_destination_catalog_v1 with (security_invoker = true) as
with catalog as (
  select d.*, coalesce(i.integration_state,'unconfigured') as integration_state,
    case
      when d.availability_override <> 'automatic' then d.availability_override
      when d.release_stage = 'coming_soon' then 'coming_soon'
      when i.integration_state in ('maintenance','disabled') then i.integration_state
      when d.standalone_launch_url is not null then 'available'
      when i.enabled and i.integration_state = 'ready' and i.launch_url ~ '^https://[^[:space:]]+$' then 'available'
      else 'coming_soon'
    end as availability,
    case
      when d.standalone_launch_url is not null then 'standalone'
      when i.enabled and i.integration_state = 'ready' and i.launch_url ~ '^https://[^[:space:]]+$' then 'network'
    end as launch_mode,
    coalesce(d.standalone_launch_url, case
      when i.enabled and i.integration_state = 'ready' and i.launch_url ~ '^https://[^[:space:]]+$' then i.launch_url
    end) as launch_url
  from public.network_destinations d
  left join public.destination_integrations i on i.game_key = d.game_key
  where d.listed
)
select slug, game_key, name, category, description, cover_url, sort_order,
  availability_override, integration_state, availability,
  case when availability = 'available' then launch_url end as launch_url,
  case when availability = 'available' then launch_mode end as launch_mode,
  website_network_sign_in, public_slug, hero_url, foreground_url, wordmark_url, accent,
  artwork_theme, release_stage, exchange_visible, featured
from catalog;

-- Resolve both routes to one visit counter.
create or replace function public.launch_network_destination_v1(p_slug text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  destination_key text;
  destination_url text;
begin
  if actor is null or public.data_api_token_audience_allowed() is not true then
    raise exception 'Sign in to record a destination launch' using errcode = '42501';
  end if;

  select c.slug, c.launch_url into destination_key, destination_url
  from public.network_destination_catalog_v1 c
  where c.slug = p_slug or c.public_slug = p_slug
  order by (c.slug = p_slug) desc limit 1;
  if destination_url is null then
    raise exception 'This destination is currently unavailable' using errcode = 'P0002';
  end if;

  insert into public.network_destination_visits as v (user_id, slug)
  values (actor, destination_key)
  on conflict (user_id,slug) do update
    set launch_count = v.launch_count + 1, last_launched_at = greatest(v.last_launched_at, excluded.last_launched_at);
  return destination_url;
end;
$$;
