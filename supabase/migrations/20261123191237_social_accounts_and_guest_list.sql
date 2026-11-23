-- Future hub sign-ups must come through an approved social provider. GoTrue
-- supplies raw_app_meta_data; the public signup payload only controls user metadata.
create function public.require_network_social_provider() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(new.raw_app_meta_data->>'provider','') not in ('discord', 'custom:telegram') then
    raise exception 'Continue with Discord or Telegram' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.require_network_social_provider() from public, anon, authenticated;
create trigger require_network_social_provider before insert on auth.users
  for each row execute function public.require_network_social_provider();

create or replace function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  claims jsonb := coalesce(event->'claims','{}'::jsonb);
  metadata jsonb := claims->'app_metadata';
  method text := coalesce(event->>'authentication_method','');
begin
  if method not in ('oauth', 'token_refresh', 'oauth_provider/authorization_code',
                    'totp', 'mfa/phone', 'mfa/webauthn', 'mfa/recovery_code')
     or (
       coalesce(metadata->>'provider','') not in ('discord', 'custom:telegram')
       and not coalesce(metadata->'providers' ?| array['discord','custom:telegram'],false)
     ) then
    raise exception 'Continue with Discord or Telegram' using errcode = '42501';
  end if;

  if nullif(claims->>'client_id','') is not null then
    claims := jsonb_set(claims, '{role}', to_jsonb('crashout_oauth_client'::text), true);
  end if;
  return jsonb_build_object('claims',claims);
end;
$$;

-- Verified public game access is separate from eligibility for network SSO.
alter table public.network_destinations add column standalone_launch_url text
  check (standalone_launch_url ~ '^https://[^[:space:]]+$');

update public.network_destinations
set name = 'Guest Łist',
    description = 'A competitive fighting game. Play in Discord servers running the bot or open the game in Telegram.',
    standalone_launch_url = 'https://guestlist.afterdarklabs.workers.dev'
where slug = 'guest-list';

create or replace view public.network_destination_catalog_v1 with (security_invoker = true) as
with catalog as (
  select d.*, coalesce(i.integration_state,'unconfigured') as integration_state,
         case
           when d.availability_override <> 'automatic' then d.availability_override
           when i.integration_state in ('maintenance','disabled') then i.integration_state
           when i.enabled and i.integration_state = 'ready'
             and i.launch_url ~ '^https://[^[:space:]]+$' then 'available'
           when d.standalone_launch_url is not null then 'available'
           else 'coming_soon'
         end as availability,
         case when i.enabled and i.integration_state = 'ready'
             and i.launch_url ~ '^https://[^[:space:]]+$' then 'network'
           when d.standalone_launch_url is not null then 'standalone'
         end as launch_mode,
         case when i.enabled and i.integration_state = 'ready'
             and i.launch_url ~ '^https://[^[:space:]]+$' then i.launch_url
           else d.standalone_launch_url end as launch_url
  from public.network_destinations d
  left join public.destination_integrations i on i.game_key = d.game_key
)
select slug, game_key, name, category, description, cover_url, sort_order,
       availability_override, integration_state, availability,
       case when availability = 'available' then launch_url end as launch_url,
       case when availability = 'available' then launch_mode end as launch_mode
from catalog;
