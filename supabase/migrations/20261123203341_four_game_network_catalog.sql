alter table public.network_destinations add column listed boolean not null default true;

update public.network_destinations set listed=false
where slug not in ('guest-list','shyst','poker','killer-among-us');
update public.destination_integrations set enabled=false,integration_state='disabled',launch_url=null
where game_key in (select game_key from public.network_destinations where not listed);

update public.network_destinations set name='Shyst',sort_order=20 where slug='shyst';
update public.network_destinations set sort_order=10 where slug='guest-list';
update public.network_destinations
set name='Pokeя',sort_order=30,standalone_launch_url='https://blackglass-poker-remaster.afterdarklabs.workers.dev'
where slug='poker';

insert into public.network_destinations(slug,name,category,description,sort_order)
values ('killer-among-us','Killeя Amøng Us','Social deduction',
        'In development. A multiplayer game of deduction and betrayal.',40);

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
       case when availability = 'available' then launch_mode end as launch_mode
from catalog;
