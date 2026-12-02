begin;
create extension if not exists pgtap with schema extensions;
select plan(9);
select results_eq(
  $$select name from public.network_destination_catalog_v1 order by sort_order$$,
  $$values ('Guest Łist'::text),('Shyst'),('Pokeя'),('Killeя Amøng Us')$$,
  'The catalog contains exactly the four current games with their approved names');
select ok((select launch_url='https://killer-among-us.afterdarklabs.workers.dev'
  and availability='available' and website_network_sign_in and description like 'In development.%'
  from public.network_destination_catalog_v1 where slug='killer-among-us'),'Killeя Amøng Us links to its Network-authenticated development playtest');
select is((select launch_url from public.network_destination_catalog_v1 where slug='poker'),
  'https://blackglass-poker-remaster.afterdarklabs.workers.dev','Poker links to its existing site');
select is((select min(integration_state) from public.destination_integrations where game_key in ('degen','mmo','rituals','realms')),
  'disabled','The previous destinations cannot authorize new identity links');
select ok(not exists(select 1 from public.destination_integrations
  where game_key in ('degen','mmo','rituals','realms') and enabled),'The previous destination adapters are inactive');
select is((select count(*) from public.network_destinations where not listed),4::bigint,
  'Removing games from discovery retains their catalog rows for historical records');
select results_eq(
  $$select slug from public.network_destination_catalog_v1 where website_network_sign_in order by sort_order$$,
  $$values ('shyst'::text),('poker'),('killer-among-us')$$,
  'Shyst, Poker, and Killer Among Us have deployed Network website entry');
select ok((select website_network_sign_in and integration_state='adapter_required'
  from public.network_destination_catalog_v1 where slug='poker'),
  'Poker website authentication is available while its separate adapter remains pending');
set local role anon;
select set_config('request.jwt.claims','{"role":"anon","iss":"supabase","ref":"local-project"}',true);
select is((select count(*) from public.network_destinations),4::bigint,
  'Direct anonymous table queries only expose the four listed games');
reset role;
select * from finish();
rollback;
