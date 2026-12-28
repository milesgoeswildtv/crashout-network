begin;
create extension if not exists pgtap with schema extensions;
select plan(9);
select results_eq(
  $$select name from public.network_destination_catalog_v1 order by sort_order$$,
  $$values ('DEGEN KILLERS CLUB'::text),('FØLDED'),('SabØtage')$$,
  'The public catalog contains exactly the three official games in display order');
select ok((select launch_url='https://degenkillersclub.com/realtime/' and website_network_sign_in
  and release_stage='playtest' and availability='available' and featured
  from public.network_destination_catalog_v1 where slug='killer-among-us'),
  'The horror game opens the verified Network-authenticated playtest');
select ok((select launch_url='https://foldedpoker.com/' and public_slug='folded'
  and website_network_sign_in and integration_state='adapter_required'
  from public.network_destination_catalog_v1 where slug='poker'),
  'The poker website can sign in while its legacy adapter remains pending');
select ok((select availability='coming_soon' and launch_url is null and not exchange_visible
  from public.network_destination_catalog_v1 where slug='shyst'),
  'The upcoming arcade has neither a launch URL nor an Exchange department');
select is((select count(*) from public.network_destination_catalog_v1 where cover_url is not null and hero_url is not null),
  3::bigint, 'Every listed game has its own cover and hero art');
select is((select count(*) from public.network_destinations where not listed),5::bigint,
  'Historical destinations remain intact');
select ok(exists(select from public.destination_integrations where game_key='guest-list'),
  'Archiving a catalog entry retains its identity integration');
select ok(not exists(select from public.destination_integrations
  where game_key in ('degen','mmo','rituals','realms') and enabled),'Older dormant adapters remain inactive');
set local role anon;
select set_config('request.jwt.claims','{"role":"anon","iss":"supabase","ref":"local-project"}',true);
select is((select count(*) from public.network_destinations),3::bigint,
  'Direct anonymous reads expose only the three listed registry rows');
reset role;
select * from finish();
rollback;
