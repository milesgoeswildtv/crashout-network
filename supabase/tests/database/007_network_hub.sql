begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

insert into auth.users(id, email, raw_app_meta_data)
values ('77777777-0000-4000-8000-000000000001','network-test-player@example.test','{"provider":"discord"}'),
       ('77777777-0000-4000-8000-000000000002','network-test-admin@example.test','{"provider":"discord"}'),
       ('77777777-0000-4000-8000-000000000003','network-test-moderator@example.test','{"provider":"discord"}');
update public.user_roles set role='admin' where user_id='77777777-0000-4000-8000-000000000002';
update public.user_roles set role='moderator' where user_id='77777777-0000-4000-8000-000000000003';
update public.destination_integrations set enabled=true, integration_state='ready', launch_url='https://arcade.example.test/'
where game_key='shyst';
update public.network_destinations set availability_override='private' where slug='killer-among-us';

set local role anon;
select set_config('request.jwt.claims','{"role":"anon","iss":"supabase","ref":"local-project"}',true);
select ok(not exists(select from public.network_destination_catalog_v1 where slug='guest-list'),'Archived game is absent from public discovery');
select ok((select availability='coming_soon' and launch_url is null from public.network_destination_catalog_v1 where slug='shyst'), 'Coming Soon suppresses an enabled game adapter’s launch');
select ok((select launch_url is null from public.network_destination_catalog_v1 where slug='killer-among-us'),'A private playtest has no public launch URL');
select ok(not has_function_privilege('anon','public.launch_network_destination_v1(text)','EXECUTE'),'Guests cannot record private activity');

set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"77777777-0000-4000-8000-000000000001"}',true);
select throws_ok($$select public.admin_publish_announcement_v1('Test','body')$$,'42501','Administrator access required','Player cannot publish announcements');
select throws_ok($$select public.admin_set_destination_availability_v1('shyst','private')$$,'42501','Administrator access required','Player cannot change availability');
select throws_ok($$select public.launch_network_destination_v1('killer-among-us')$$,'P0002','This destination is currently unavailable','Private playtest launches fail closed');
select throws_ok($$select public.launch_network_destination_v1('sabotage')$$,'P0002','This destination is currently unavailable','Coming Soon blocks launch through the RPC');
select is(public.launch_network_destination_v1('poker'),'https://foldedpoker.com/','An existing deep link returns the official URL');
select is(public.launch_network_destination_v1('folded'),'https://foldedpoker.com/','The new public slug returns the same URL');
select is((select launch_count from public.network_destination_visits where slug='poker'),2::bigint,'Both routes record in the same player history');
select ok(not has_table_privilege('authenticated','public.network_destination_visits','INSERT'),'Player cannot write visit rows directly');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"77777777-0000-4000-8000-000000000003"}',true);
select is((select count(*) from public.network_destination_visits),0::bigint,'Another player cannot read the history');
select throws_ok($$select public.admin_publish_announcement_v1('Test','body')$$,'42501','Administrator access required','Moderators cannot publish announcements');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"shyst-client","sub":"77777777-0000-4000-8000-000000000002"}',true);
select throws_ok($$select public.admin_set_destination_availability_v1('shyst','private')$$,'42501','Administrator access required','An OAuth ID token cannot call admin RPCs');
select throws_ok($$select public.launch_network_destination_v1('shyst')$$,'42501','Sign in to record a destination launch','An OAuth ID token cannot create launch activity');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"77777777-0000-4000-8000-000000000002"}',true);
select lives_ok($$select public.admin_set_destination_availability_v1('shyst','maintenance')$$,'Administrator can put the hub route in maintenance');
select ok((select availability='maintenance' and launch_url is null from public.network_destination_catalog_v1 where slug='shyst'),'Maintenance removes the launch from the directory');
select throws_ok($$select public.launch_network_destination_v1('shyst')$$,'P0002','This destination is currently unavailable','Maintenance also blocks the launch RPC');
select lives_ok($$select public.admin_publish_announcement_v1('Network QA','Maintenance notice')$$,'Administrator can publish a real announcement');
select is((select count(*) from public.network_announcements where title='Network QA'),1::bigint,'Published announcements are readable');
select lives_ok($$select public.admin_withdraw_announcement_v1(id) from public.network_announcements where title='Network QA'$$,'Administrator can withdraw an announcement');

reset role;
select is((select count(*) from public.audit_log where actor='77777777-0000-4000-8000-000000000002'
  and action in ('destination_availability_changed','announcement_published','announcement_withdrawn')),3::bigint,'All changes are audited');
select * from finish();
rollback;
