-- Use a disposable database. All fixture records roll back.
begin;
insert into auth.users(id,raw_app_meta_data) values ('10000000-0000-4000-8000-000000000001','{"provider":"discord"}'),('10000000-0000-4000-8000-000000000002','{"provider":"discord"}');
insert into public.shop_products(id,game_key,sku,name,currency_code,price,item_type,item_key,per_user_limit)
 values('20000000-0000-4000-8000-000000000001','guest-list','TEST_LIGHT','Test','TEST',4,'cosmetic','test_light',1);
insert into public.guest_cosmetics values
 ('test_light','samoxic','samoxic_lighter','weapon','20000000-0000-4000-8000-000000000001','test','test','Test',''),
 ('test_tags','wescoastin','wescoastin_dog_tags','weapon',null,'test','test','Tags',''),
 ('test_aura','samoxic',null,'vfx',null,'test','test','Aura',''),
 ('test_outfit','samoxic',null,'character',null,'test','test','Look','');
insert into public.guest_cosmetic_versions select cosmetic_id,1,'draft','{"images":{}}' from public.guest_cosmetics;
update public.guest_cosmetic_versions set asset_manifest='{"images":{"tags":"tags.png","chain":"chain.png","companion":"dog.png","portrait":"portrait.png"}}' where cosmetic_id='test_tags';
do $$ begin
 if (select count(*) from public.guest_weapon_families)<>12 then raise exception 'Roster'; end if;
 begin
  update public.shop_products set active=true where item_key='test_light';
  raise exception 'Draft product activated' using errcode='XX000';
 exception when raise_exception then null; end;
end $$;
set local role anon;
do $$ begin if exists(select from public.guest_armory_catalog) then raise exception 'Draft visible';end if;end $$;
reset role;
update public.guest_cosmetic_versions set release_status='reviewed';
update public.guest_cosmetic_versions set release_status='approved';
update public.guest_cosmetic_versions set release_status='published';
update public.shop_products set active=true where item_key='test_light';
insert into public.game_wallets(user_id,game_key,currency_code,balance) values('10000000-0000-4000-8000-000000000001','guest-list','TEST',10);
insert into public.game_links(user_id,game_key,external_player_id) values('10000000-0000-4000-8000-000000000001','guest-list','armory-fixture');
set local role authenticated;
set local request.jwt.claims='{"role":"authenticated","aud":"authenticated","sub":"10000000-0000-4000-8000-000000000001"}';
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
do $$ begin
 begin perform public.equip_guest_cosmetic('samoxic','weapon','test_light');raise exception 'Unowned equip' using errcode='XX000';exception when raise_exception then null;end;
 perform public.purchase_shop_product('20000000-0000-4000-8000-000000000001',1);
 begin perform public.purchase_shop_product('20000000-0000-4000-8000-000000000001',1);raise exception 'Duplicate' using errcode='XX000';exception when raise_exception then null;end;
 begin perform public.equip_guest_cosmetic('leda','weapon','test_light');raise exception 'Wrong fighter' using errcode='XX000';exception when raise_exception then null;end;
 begin update public.game_wallets set balance=9999;raise exception 'Client wallet write' using errcode='XX000';exception when insufficient_privilege then null;end;
 begin update public.shop_products set price=1;raise exception 'Client repricing' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform public.equip_guest_cosmetic('wescoastin','weapon','test_tags');
 perform public.equip_guest_cosmetic('samoxic','weapon','test_light');
 perform public.equip_guest_cosmetic('samoxic','vfx','test_aura');
 perform public.equip_guest_cosmetic('samoxic','character','test_outfit');
end $$;
set local request.jwt.claims='{"role":"authenticated","aud":"authenticated","sub":"10000000-0000-4000-8000-000000000002"}';
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
do $$ begin if exists(select from public.guest_loadouts) then raise exception 'Cross-account loadout';end if;end $$;
reset role;
do $$ begin
 if (select balance from public.game_wallets where currency_code='TEST')<>6 then raise exception 'Wrong debit';end if;
 if not (public.guest_match_appearance('armory-fixture','gen2-sam') ?& array['character','weapon','vfx']) then raise exception 'Independent slots lost';end if;
 if not ((public.guest_match_appearance('armory-fixture','gen2-wescoastin')#>'{weapon,manifest,images}') ?& array['tags','chain','portrait','companion']) then raise exception 'Incomplete companion package';end if;
 if public.guest_match_appearance('unlinked','gen2-sam')<>'{}' then raise exception 'Unlinked player';end if;
end $$;
rollback;
