begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values
  ('99999999-0000-4000-8000-000000000001','{"provider":"discord"}','{"username":"feed_writer"}'),
  ('99999999-0000-4000-8000-000000000002','{"provider":"discord"}','{"username":"feed_friend"}'),
  ('99999999-0000-4000-8000-000000000003','{"provider":"discord"}','{"username":"feed_reader"}'),
  ('99999999-0000-4000-8000-000000000004','{"provider":"discord"}','{"username":"feed_moderator"}');
update public.user_roles set role='moderator' where user_id='99999999-0000-4000-8000-000000000004';
insert into public.friendships(requester,addressee,status) values
  ('99999999-0000-4000-8000-000000000002','99999999-0000-4000-8000-000000000001','accepted'),
  ('99999999-0000-4000-8000-000000000001','99999999-0000-4000-8000-000000000003','pending');

select ok(not has_schema_privilege('authenticated','network_feed','USAGE'),'Feed tables are private');
select ok(not has_function_privilege('anon','public.read_network_feed_v1(text,uuid,timestamptz,uuid)','EXECUTE'),'Guests cannot read the feed');

set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"99999999-0000-4000-8000-000000000001"}',true);
select set_config('test.feed.post',public.publish_feed_entry_v1('Friends only test','friends')::text,true);
select set_config('test.feed.network',public.publish_feed_entry_v1('Network test')::text,true);
select is(jsonb_array_length(public.read_network_feed_v1('network')->'items'),1,'Network tab shows network posts');
select is(jsonb_array_length(public.read_network_feed_v1('friends')->'items'),2,'A player can find their own posts in the friends tab');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"99999999-0000-4000-8000-000000000003"}',true);
select is(jsonb_array_length(public.read_network_feed_v1('friends')->'items'),0,'A pending request does not grant access');
select throws_ok(
  $$select public.read_network_feed_v1(p_post_id=>current_setting('test.feed.post')::uuid)$$,
  'P0002','This post is unavailable','Direct post link respects friends visibility');
select throws_ok(
  $$select public.publish_feed_entry_v1('Private reply',p_parent_id=>current_setting('test.feed.post')::uuid)$$,
  'P0002','This post is unavailable','Ineligible readers cannot reply');
select throws_ok(
  $$select public.manage_feed_entry_v1(current_setting('test.feed.network')::uuid,'Overwrite')$$,
  'P0002','This entry is unavailable to edit','A player cannot edit another author’s post');
select throws_ok($$select public.list_feed_reports_v1()$$,'42501','Moderator access required','Players cannot read moderation reports');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"99999999-0000-4000-8000-000000000002"}',true);
select is(jsonb_array_length(public.read_network_feed_v1('friends')->'items'),2,'Accepted friends can read either audience in Friends');
select lives_ok(
  $$select public.publish_feed_entry_v1('Private reply',p_parent_id=>current_setting('test.feed.post')::uuid)$$,
  'An eligible friend can reply');
select public.set_feed_reaction_v1(current_setting('test.feed.post')::uuid,true);
select public.set_feed_reaction_v1(current_setting('test.feed.post')::uuid,true);
select is(public.read_network_feed_v1(p_post_id=>current_setting('test.feed.post')::uuid)->'post'->>'reaction_count','1',
  'Applying the same reaction twice is idempotent');
select is(jsonb_array_length(public.read_network_feed_v1(p_post_id=>current_setting('test.feed.post')::uuid)->'items'),1,
  'Thread returns the eligible reply');

reset role;
select is((select body from public.notifications where user_id='99999999-0000-4000-8000-000000000001'),
  'Someone replied to your post in the Network feed.','Reply notification keeps private text outside the inbox');
delete from public.friendships where requester='99999999-0000-4000-8000-000000000002';
set local role authenticated;
select throws_ok(
  $$select public.read_network_feed_v1(p_post_id=>current_setting('test.feed.post')::uuid)$$,
  'P0002','This post is unavailable','Friend removal revokes thread access');

select public.report_feed_entry_v1(current_setting('test.feed.network')::uuid,'spam','Moderator fixture');
select public.report_feed_entry_v1(current_setting('test.feed.network')::uuid,'spam','Moderator fixture');

reset role;
insert into public.user_blocks(blocker,blocked) values
  ('99999999-0000-4000-8000-000000000003','99999999-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"99999999-0000-4000-8000-000000000003"}',true);
select is(jsonb_array_length(public.read_network_feed_v1()->'items'),0,'A block hides posts in either direction');
select set_config('request.jwt.claims','{"role":"authenticated","aud":"destination-client","sub":"99999999-0000-4000-8000-000000000003"}',true);
select throws_ok($$select public.read_network_feed_v1()$$,'42501','Sign in to use the Network feed','Destination tokens cannot read the feed');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"99999999-0000-4000-8000-000000000004"}',true);
select is(jsonb_array_length(public.list_feed_reports_v1()),1,'Staff review has one report per player and entry');
select lives_ok(
  $$select public.review_feed_report_v1((public.list_feed_reports_v1()->0->>'id')::uuid,'remove')$$,
  'Staff can remove reported content');
select is(jsonb_array_length(public.list_feed_reports_v1()),0,'Resolution clears the review queue');
select throws_ok(
  $$select public.read_network_feed_v1(p_post_id=>current_setting('test.feed.network')::uuid)$$,
  'P0002','This post is unavailable','Removed content is unavailable through a direct link');

reset role;
select is((select count(*) from public.audit_log where action='feed.report_reviewed'),1::bigint,'Moderation writes a single audit event');
insert into network_feed.entries(author_id,audience,body,created_at)
select '99999999-0000-4000-8000-000000000001','network','Pagination fixture '|| n, now()
from generate_series(1,22) n;

set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"99999999-0000-4000-8000-000000000001"}',true);
select set_config('test.feed.first_page',public.read_network_feed_v1()::text,true);
select is(jsonb_array_length(current_setting('test.feed.first_page')::jsonb->'items'),20,'Feed enforces the page size');
select is(current_setting('test.feed.first_page')::jsonb->>'has_more','true','A full page indicates more entries');
select is(jsonb_array_length(public.read_network_feed_v1(
  p_before_at=>(current_setting('test.feed.first_page')::jsonb->'items'->19->>'created_at')::timestamptz,
  p_before_id=>(current_setting('test.feed.first_page')::jsonb->'items'->19->>'id')::uuid
)->'items'),2,'The cursor accounts for tied timestamps');
select throws_ok(
  $$select public.publish_feed_entry_v1('Rate limited post')$$,
  '22023','Wait a minute before posting again','The server rejects bursts of new posts');
select lives_ok(
  $$select public.manage_feed_entry_v1(current_setting('test.feed.post')::uuid,'Edited friends-only post')$$,
  'An author can edit the text of an existing friends-only post');
reset role;
select * from finish();
rollback;
