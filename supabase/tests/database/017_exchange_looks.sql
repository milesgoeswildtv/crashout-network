begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_temp;
select plan(1);
do $$
declare
 buyer uuid:='68a45638-00a8-432a-99fc-bd2500000060'; one uuid; offer uuid;
 outfit jsonb; resale jsonb; ticket uuid:=gen_random_uuid(); n integer;
begin
 insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values(buyer,'{"provider":"discord"}','{"username":"look_fitting"}');
 update network_economy.settings set enabled=true;
 perform network_economy.coin(buyer,30000,'test',gen_random_uuid(),'Exchange fitting');
 select id into strict one from public.shop_products where sku='DEGEN-DROP-HEAD-TAG-FACE' and game_key is null;
 select id into strict offer from public.shop_products where sku='DEGEN-SET-COAT-CHECK' and game_key is null;
 select value into strict resale from jsonb_array_elements(network_economy.catalog(buyer,false)) where value->>'id'=offer::text;
 if (resale->>'price')::int<>5200 then raise exception 'Wrong new set price'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',buyer,'role','authenticated','aud','authenticated')::text,true);
 perform public.network_purchase_v1(one,gen_random_uuid(),1300);
 select value into strict resale from jsonb_array_elements(network_economy.catalog(buyer,false)) where value->>'id'=offer::text;
 if (resale->>'price')::int<>4160 then raise exception 'Wrong four-piece quote'; end if;
 begin
   perform public.network_purchase_v1(offer,gen_random_uuid(),5200);
   raise exception 'Old quote accepted';
 exception when raise_exception then
   if sqlerrm not like 'Price changed%' then raise; end if;
 end;
 perform public.network_purchase_v1(offer,ticket,4160);
 perform public.network_purchase_v1(offer,ticket,4160);
 perform public.network_purchase_v1((select id from public.shop_products where sku='DEGEN-SET-LOADED-DICE'),gen_random_uuid(),5200);
 perform public.network_purchase_v1((select id from public.shop_products where sku='DEGEN-SET-HOUSE-ALWAYS-WINS'),gen_random_uuid(),5200);
 select count(*) into n from public.player_inventory v join network_economy.degen_parts p using(product_id) where v.user_id=buyer;
 if n<>15 then raise exception 'Expected fifteen unique body pieces, got %',n; end if;
 select jsonb_object_agg(definition->>'slot',id) into outfit from network_economy.degen_parts
 where id in ('drop-head-house-edge','drop-arms-sleeve-claims','drop-torso-pit-boss','drop-legs-wrong-pocket','drop-feet-boxcars');
 perform public.network_degen_save_v1(1,'Crossed dress code',outfit,0);
 if public.network_degen_loadouts_v1()->'loadouts'->0->'items' is distinct from outfit then raise exception 'Mixed look failed round trip'; end if;
end $$;
select pass('Opening sets sell whole or by piece, credit owned pieces, grant exactly fifteen items and persist a mixed outfit');
select * from finish();
rollback;
