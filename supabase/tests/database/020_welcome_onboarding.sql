begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_temp;
select plan(16);

insert into auth.users(id,raw_app_meta_data,raw_user_meta_data,created_at)
values
  ('23000000-0000-4000-8000-000000000001','{"provider":"discord"}','{"username":"welcome_new"}',now()),
  ('23000000-0000-4000-8000-000000000002','{"provider":"discord"}','{"username":"welcome_legacy"}',now());
delete from network_onboarding.tours where user_id = '23000000-0000-4000-8000-000000000002';
update network_economy.settings set enabled = true;
update network_economy.degen_starter_sets set signup_from = '2000-01-01';

select ok(not has_function_privilege('anon','public.network_onboarding_v1(text,integer,text)','EXECUTE')
  and not has_table_privilege('authenticated','network_onboarding.tours','SELECT,INSERT,UPDATE,DELETE'),
  'Tour state is reachable through authenticated, account-scoped RPCs only');

select set_config('request.jwt.claims','{"sub":"23000000-0000-4000-8000-000000000001","role":"authenticated","aud":"authenticated"}',true);
set local role authenticated;
select is(public.network_onboarding_v1()->>'status','welcome','New accounts get an invitation');
select is(public.network_onboarding_v1('start',0)->>'step','adopt','Accepting starts at real adoption');
select is(public.network_onboarding_v1('move',1,'exchange')->>'step','exchange','The current stop is stored on the account');
select is(public.network_onboarding_v1('skip',1)->>'status','guided','A stale device cannot overwrite newer progress');
select is(public.network_onboarding_v1('finish',2)->>'status','guided','Finishing requires the closing stop');
select is(public.network_onboarding_v1('move',2,'home')->>'step','home','The closing stop is persisted');
select is(public.network_onboarding_v1('finish',3)->>'status','completed','Completion is saved');
select is(public.network_onboarding_v1('replay',4)->>'step','adopt','Replay starts at the first stop');
select ok(public.network_onboarding_v1('skip',5)->>'completedAt' is not null,'Skipping a replay preserves prior completion');
select is(public.network_degen_choose_original_v2('no-change')->'starterOriginals'->>'selected','no-change',
  'The ordinary starter grant works after skipping the tour');

select is(public.network_degen_choose_original_v2('mold-money')->'starterOriginals'->>'selected','no-change',
  'A repeated claim for another model cannot replace the original');
reset role;
select is((select count(*) from public.player_inventory where user_id = '23000000-0000-4000-8000-000000000001'),
  5::bigint, 'Repeated claims do not grant additional starter assets');
select is(deoen_life.progress('23000000-0000-4000-8000-000000000001')->>'level','1',
  'The starter transaction initializes existing companion progression at Level 1');
select set_config('request.jwt.claims','{"sub":"23000000-0000-4000-8000-000000000002","role":"authenticated","aud":"authenticated"}',true);
set local role authenticated;
select is(public.network_onboarding_v1()->>'status','idle','A pre-migration account does not get the welcome');
select is(public.network_onboarding_v1('replay',0)->>'status','guided','Existing accounts can manually start the tour');

select * from finish();
rollback;
