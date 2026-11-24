alter table public.network_destinations
  add column website_network_sign_in boolean not null default false;

update public.network_destinations
set website_network_sign_in = true
where slug in ('shyst', 'poker');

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
  where d.listed
)
select slug, game_key, name, category, description, cover_url, sort_order,
       availability_override, integration_state, availability,
       case when availability = 'available' then launch_url end as launch_url,
       case when availability = 'available' then launch_mode end as launch_mode,
       website_network_sign_in
from catalog;
