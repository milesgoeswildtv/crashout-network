begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_temp;
select no_plan();

insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values
 ('e2400000-0000-4000-8000-000000000001','{"provider":"discord"}','{"username":"profile_a"}'),
 ('e2400000-0000-4000-8000-000000000002','{"provider":"discord"}','{"username":"profile_b"}'),
 ('e2400000-0000-4000-8000-000000000003','{"provider":"discord"}','{"username":"profile_staff"}');
update public.user_roles set role='admin' where user_id='e2400000-0000-4000-8000-000000000003';
update network_economy.settings set enabled=true;
create function pg_temp.profile_member(p_id uuid) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',p_id,'role','authenticated','aud','authenticated')::text,true)
$$;
create function pg_temp.layout_product(p_key text) returns uuid language sql as $$
 select product_id from network_economy.profile_layouts where layout_key=p_key
$$;
create function pg_temp.member_player(p_id uuid) returns text language sql as $$
 select player_id::text from public.profiles where id=p_id
$$;

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select is(jsonb_array_length(public.network_profile_layouts_v1()),5,'Five collectible layouts are registered');
select set_config('request.jwt.claims','{"role":"anon","client_id":"game-client"}',true);
select is(public.network_profile_layouts_v1(),'[]'::jsonb,'Client tokens cannot use the publishable-key layout path');
reset role;
select ok(not exists(select from network_economy.profile_layouts l join network_economy.items i on i.product_id=l.product_id
  where i.published or i.price_override is not null),'Layout grants are usable before pricing and publication');
select ok(not has_function_privilege('anon','public.network_save_profile_v1(jsonb,jsonb,boolean)','EXECUTE'),'Guests cannot save');
select ok(not has_table_privilege('authenticated','network_economy.profile_showcases','SELECT'),'Showcase preferences cannot be read directly');

select pg_temp.profile_member('e2400000-0000-4000-8000-000000000001');
select is(public.network_profile_setup_v1()->'selection','{}'::jsonb,'Fresh profiles have empty showcase choices');
select throws_ok(
 format('select public.network_save_profile_v1(%L,%L,false)',jsonb_build_object('profile-layout',pg_temp.layout_product('monolith')),'{}'),
 'P0001','Cosmetic unavailable for this slot','An unowned preview cannot be equipped');
select throws_ok(format('select public.network_equip_v1(%L,%L,%L)','network','profile-layout',pg_temp.layout_product('immersion')),
 'P0001','Cosmetic unavailable for this slot','The existing Vault path also checks ownership');
select throws_ok($$select public.network_save_profile_v1('{"profile-layout":null}','{"achievement":"fake"}',true)$$,
 'P0001','Select available games and accomplishments or cosmetics from your own account','Unverified showcase choices are rejected');
select throws_ok(format($f$select public.network_admin_profile_manifest_v1(%L,'{}')$f$,pg_temp.layout_product('monolith')),
 '42501','Administrator access required','Members cannot assign asset metadata');

select pg_temp.profile_member('e2400000-0000-4000-8000-000000000003');
select lives_ok(format($f$select public.network_admin_adjust_v1('e2400000-0000-4000-8000-000000000031',%L,'cosmetic',null,%L,'Profile grant QA')$f$,
 pg_temp.member_player('e2400000-0000-4000-8000-000000000001'),pg_temp.layout_product('monolith')),'The normal grant path supports layouts');
select lives_ok(format($f$select public.network_admin_profile_manifest_v1(%L,'{"version":1,"variants":[{"role":"wide","kind":"image","src":"/assets/profile/layout-study.svg","focus":[40,50]}]}')$f$,
 pg_temp.layout_product('monolith')),'Administrators can register a validated manifest');
select throws_ok(format($f$select public.network_admin_profile_manifest_v1(%L,'{"version":1,"variants":[{"role":"wide","kind":"image","src":"data:text/html,unsafe"}]}')$f$,
 pg_temp.layout_product('monolith')),'P0001','Asset URLs must use HTTPS or /assets/','Inline markup URLs are rejected');

select network_economy.coin('e2400000-0000-4000-8000-000000000001',200,'adjustment','e2400000-0000-4000-8000-000000000033','Profile purchase QA');
update network_economy.items set published=true,price_override=125 where product_id=pg_temp.layout_product('centerstage');
select pg_temp.profile_member('e2400000-0000-4000-8000-000000000001');
select lives_ok(format($f$select public.network_purchase_v1(%L,'e2400000-0000-4000-8000-000000000032',125)$f$,
 pg_temp.layout_product('centerstage')),'The existing COIN purchase path grants and charges for an approved layout');
select is((select balance from public.game_wallets where user_id='e2400000-0000-4000-8000-000000000001' and game_key is null),
 75::bigint,'The layout was charged to the existing wallet');
select lives_ok(format('select public.network_save_profile_v1(%L,%L,true)',
 jsonb_build_object('profile-layout',pg_temp.layout_product('monolith')),jsonb_build_object('rep',true)),'Owned layout and showcase save atomically');
select is(public.network_profile_cosmetics_v1(array[pg_temp.member_player('e2400000-0000-4000-8000-000000000001')])
 #>> array[pg_temp.member_player('e2400000-0000-4000-8000-000000000001'),'items','profile-layout','layout_key'],
 'monolith','Public profile returns the equipped layout metadata');
select lives_ok(format('select public.network_save_profile_v1(%L,%L,false)',
 jsonb_build_object('profile-layout',pg_temp.layout_product('centerstage')),jsonb_build_object('rep',true)),'Switching layouts preserves other ownership');
select is((select count(*) from public.player_inventory v join network_economy.profile_layouts l on l.product_id=v.product_id
 where user_id='e2400000-0000-4000-8000-000000000001'),2::bigint,'Both collected layouts remain owned');

insert into network_economy.profile_showcases(user_id,selection,published)
values('e2400000-0000-4000-8000-000000000001','{"game":"retired-game"}',false)
on conflict(user_id) do update set selection=excluded.selection;
select lives_ok($$select public.network_save_profile_v1('{"profile-layout":null}','{"game":"retired-game"}',false)$$,
 'A previously saved unavailable showcase does not prevent layout changes');

select pg_temp.profile_member('e2400000-0000-4000-8000-000000000002');
select is(public.network_profile_cosmetics_v1(array[pg_temp.member_player('e2400000-0000-4000-8000-000000000001')])
 #> array[pg_temp.member_player('e2400000-0000-4000-8000-000000000001'),'showcases'],
 '[]'::jsonb,'Other members cannot read an unpublished showcase');
insert into public.user_blocks(blocker,blocked) values
 ('e2400000-0000-4000-8000-000000000001','e2400000-0000-4000-8000-000000000002');
select is(public.network_profile_cosmetics_v1(array[pg_temp.member_player('e2400000-0000-4000-8000-000000000001')]),
 '{}'::jsonb,'Blocked members cannot see the layout or profile cosmetics');
select * from finish();
rollback;
