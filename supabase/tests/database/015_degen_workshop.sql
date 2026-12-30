begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_temp;
select plan(1);

insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values
 ('97210000-0000-4000-8000-000000000001','{"provider":"discord"}','{"username":"degen_alfa"}'),
 ('97210000-0000-4000-8000-000000000002','{"provider":"discord"}','{"username":"degen_beta"}');

update network_economy.settings set enabled=true;
update network_economy.items set published=true where collection_id='degen-street-icons' and acquisition='market';
select network_economy.coin('97210000-0000-4000-8000-000000000001',15000,'test','97210000-0000-4000-8000-000000000003','Test wallet');

create function pg_temp.assert(ok boolean, details text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%', details; end if;
end
$$;

create function pg_temp.fails(query text, expected text) returns void language plpgsql as $$
begin
  begin execute query;
  exception when others then
    perform pg_temp.assert(sqlerrm=expected, 'Expected '||expected||', got '||sqlerrm);
    return;
  end;
  raise exception 'Expected rejection: %', expected;
end
$$;

select pg_temp.assert(not has_function_privilege('anon','public.network_degen_save_v1(integer,text,jsonb,integer)','EXECUTE'),'anon save privilege');
select pg_temp.assert(not has_table_privilege('authenticated','network_economy.degen_loadouts','SELECT'),'direct loadout read privilege');
select pg_temp.assert((select count(*) from network_economy.degen_parts part
  join network_economy.items item using (product_id)
  where part.definition->>'assetVersion'='2'
    and item.asset='/assets/degen/v2/'||part.id||'.glb' and item.asset=part.definition->>'model'
    and item.preview=part.definition->>'preview') >= 30,'launch asset and exchange preview versions agree');
select pg_temp.assert((select name from network_economy.rarities where id='degen')='DeØen','rarity display name');

do $$
declare
  first_player uuid:='97210000-0000-4000-8000-000000000001';
  second_player uuid:='97210000-0000-4000-8000-000000000002';
  request uuid:='97210000-0000-4000-8000-000000000004';
  starter jsonb; street jsonb; street_bundle uuid; head_product uuid; head_key text; player_id text;
begin
  select jsonb_object_agg(definition->>'slot',id) into starter from network_economy.degen_parts
    where definition->>'kind'='primary' and definition->>'unlock'='starter';
  select id into street_bundle from public.shop_products where sku='DEGEN-SET-STREET-ICONS';
  select jsonb_object_agg(coalesce(part.definition->>'category',part.definition->>'slot'),part.id)
    into street from network_economy.degen_parts part
    join network_economy.bundle_members members on members.member=part.product_id
    where members.bundle=street_bundle;
  select product_id into head_product from network_economy.degen_parts where id=street->>'head';
  select p.player_id into player_id from public.profiles p where p.id=first_player;

  perform set_config('request.jwt.claims',jsonb_build_object(
    'sub',first_player,'role','authenticated','aud','authenticated','client_id','game-client')::text,true);
  set local role authenticated;
  perform pg_temp.fails('select public.network_degen_loadouts_v1()', 'Sign in with a NetwØrk account');
  perform pg_temp.fails('select public.network_degen_claim_starter_v1()', 'Sign in with a NetwØrk account');
  perform pg_temp.fails('select public.network_degen_portraits_v1(array[]::text[])', 'Sign in with a NetwØrk account');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',first_player,'role','authenticated','aud','authenticated')::text,true);
  perform pg_temp.fails(format('select public.network_degen_save_v1(1,%L,%L,0)','First',starter),
    'A DEGEN item is unowned or assigned to the wrong slot');
  perform public.network_degen_claim_starter_v1();
  perform public.network_degen_claim_starter_v1();
  perform pg_temp.assert((public.network_degen_save_v1(1,'First',starter,0)->'loadouts'->0->>'active')::boolean,'starter save');
  perform pg_temp.fails(format('select public.network_degen_save_v1(1,%L,%L,0)','Conflict',starter),
    'This loadout changed on another device. Reload the Workshop.');
  perform pg_temp.fails(format('select public.network_degen_save_v1(2,%L,%L,0)','Wrong slot',jsonb_set(starter,'{feet}',starter->'head')),
    'A DEGEN item is unowned or assigned to the wrong slot');
  perform pg_temp.fails(format('select public.network_degen_save_v1(2,%L,%L,0)','Missing slot',starter-'feet'),
    'The build needs five body parts and compatible accessories');

  perform public.network_purchase_v1(street_bundle,request,8900);
  perform public.network_purchase_v1(street_bundle,request,8900);
  perform pg_temp.fails(format('select public.network_equip_v1(%L,%L,%L)','network','degen-primary',head_product),
    'Equip DEGEN components through the workshop');
  perform pg_temp.fails(format('select public.network_degen_save_v1(2,%L,%L,0)','Bad socket',street||jsonb_build_object('head',starter->'head')),
    'The build needs five body parts and compatible accessories');
  perform public.network_degen_save_v1(2,'Second',street,0);
  perform pg_temp.assert(jsonb_array_length(public.network_degen_loadouts_v1()->'loadouts')=2,'two saved presets');
  perform pg_temp.assert(public.network_degen_portraits_v1(array[player_id])->>player_id=street->>'head','active portrait follows saved slot');
  reset role;

  perform pg_temp.assert((select balance from public.game_wallets where user_id=first_player and game_key is null)=6100,'existing wallet debited once');
  perform pg_temp.assert((select count(*) from public.player_inventory where user_id=first_player and game_key is null)=21,
    'starter and bundle grant their pieces exactly once');
  perform pg_temp.assert(not network_economy.compatible(head_product,'poker'),'DEGEN head excluded from game entitlements');
  perform pg_temp.assert(not network_economy.compatible(street_bundle,'poker'),'DEGEN bundle excluded from game entitlements');

  perform set_config('request.jwt.claims',jsonb_build_object('sub',second_player,'role','authenticated','aud','authenticated')::text,true);
  set local role authenticated;
  perform pg_temp.assert(public.network_degen_loadouts_v1()->'loadouts'='[]'::jsonb,'private loadouts across accounts');
  perform pg_temp.assert(public.network_degen_portraits_v1(array[player_id])->>player_id=street->>'head','public head thumbnail key');
  perform pg_temp.fails(format('select public.network_degen_save_v1(1,%L,%L,0)','Other user',street),
    'A DEGEN item is unowned or assigned to the wrong slot');
  reset role;

  insert into public.user_blocks(blocker,blocked) values(first_player,second_player);
  set local role authenticated;
  perform pg_temp.assert(public.network_degen_portraits_v1(array[player_id])='{}'::jsonb,'block-aware thumbnail');
  reset role;

  delete from public.player_inventory where user_id=first_player and product_id=head_product;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',first_player,'role','authenticated','aud','authenticated')::text,true);
  set local role authenticated;
  perform pg_temp.assert(public.network_degen_portraits_v1(array[player_id])='{}'::jsonb,'portrait suppressed when a primary entitlement is revoked');
  reset role;
end
$$;

do $$
declare
  buyer uuid := '97210000-0000-4000-8000-000000000002';
  purchase_key uuid := '97210000-0000-4000-8000-000000000061';
  halo_id uuid; base jsonb; visible jsonb;
begin
  select product_id into strict halo_id from network_economy.degen_parts where id='drop-head-exit-sign-halo';
  perform network_economy.coin(buyer,3000,'test','97210000-0000-4000-8000-000000000060','Halo fitting wallet');
  select jsonb_object_agg(definition->>'slot',id) into base from network_economy.degen_parts
    where definition->>'kind'='primary' and definition->>'unlock'='starter';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',buyer,'role','authenticated','aud','authenticated')::text,true);
  set local role authenticated;
  select value into strict visible from jsonb_array_elements(public.network_member_economy_v1()->'catalog') where value->>'id'=halo_id::text;
  perform pg_temp.assert((visible->>'price')::int=2700,'Halo price in Exchange');
  perform public.network_degen_claim_starter_v1();
  perform public.network_purchase_v1(halo_id,purchase_key,2700);
  perform public.network_purchase_v1(halo_id,purchase_key,2700);
  perform public.network_degen_save_v1(1,'Exit sign',base||jsonb_build_object('head-crown','drop-head-exit-sign-halo'),0);
  perform pg_temp.assert(public.network_degen_loadouts_v1()->'loadouts'->0->'items'->>'head-crown'='drop-head-exit-sign-halo','Purchased halo equips on starter head');
  reset role;
  perform pg_temp.assert((select balance from public.game_wallets where user_id=buyer and game_key is null)=300,'Repeated halo purchase charges once');
end
$$;

select pass('DEGEN ownership, fit, presets, audience, and existing CØIN transactions');
select * from finish();
rollback;
