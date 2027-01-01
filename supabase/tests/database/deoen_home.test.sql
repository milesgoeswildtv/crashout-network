begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users(id, raw_app_meta_data, raw_user_meta_data) values
  ('ded00000-0000-4000-8000-000000000001', '{"provider":"discord"}', '{"username":"deoen_writer"}'),
  ('ded00000-0000-4000-8000-000000000002', '{"provider":"discord"}', '{"username":"deoen_reader"}');

insert into network_feed.entries(id, author_id, audience, body, clip_path) values
  ('ded00000-0000-4000-8000-000000000010', 'ded00000-0000-4000-8000-000000000002', 'network',
   'Free-play highlight', 'ded00000-0000-4000-8000-000000000002/ded00000-0000-4000-8000-000000000010.webm'),
  ('ded00000-0000-4000-8000-000000000011', 'ded00000-0000-4000-8000-000000000002', 'friends',
   'Friends clip', 'ded00000-0000-4000-8000-000000000002/ded00000-0000-4000-8000-000000000011.webm');

insert into network_feed.highlight_sources(entry_id, game_slug, free_play_table_code) values
  ('ded00000-0000-4000-8000-000000000010', 'poker', 'ABC123'),
  ('ded00000-0000-4000-8000-000000000011', 'poker', 'DEF456');

update public.profiles set avatar_url = 'https://example.org/account-photo.jpg'
where id = 'ded00000-0000-4000-8000-000000000001';

select set_config('test.deoen.writer', (select player_id from public.profiles
  where id = 'ded00000-0000-4000-8000-000000000001'), true);

set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"ded00000-0000-4000-8000-000000000001"}',true);
select is(public.read_my_deoen_v1()->>'portrait', '/assets/degen/v5/starter-no-change-head.webp',
  'The default DeØen is a Workshop asset even when an account photo exists');
select is(public.read_my_deoen_v1()->>'finish', 'flash', 'A new member gets the starter finish');
select is(public.save_my_deoen_v1('silver', ' New here ')->>'status', 'New here', 'A member can save their look and status');
select throws_ok($$select public.save_my_deoen_v1('unknown', '')$$, '23514', null, 'Unknown finishes are rejected');
select lives_ok($$select public.publish_feed_entry_v1('Hello from the lounge')$$, 'A new member can post to the lounge');
select lives_ok($$select public.publish_feed_entry_v1('Great hand', p_parent_id => 'ded00000-0000-4000-8000-000000000010')$$,
  'A new member can reply to a highlight');
select is(public.read_house_highlight_v1('ded00000-0000-4000-8000-000000000010')->>'table_code', 'ABC123',
  'An eligible viewer receives the trusted source-room code');
select ok(public.read_house_highlight_v1('ded00000-0000-4000-8000-000000000011') is null,
  'A friends-only clip and its source-room code stay out of house highlights');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"ded00000-0000-4000-8000-000000000002"}',true);
select is(public.read_my_deoen_v1()->>'finish', 'flash', 'Changing the first look cannot affect the second member');
select is(public.read_network_feed_v1(p_post_id => 'ded00000-0000-4000-8000-000000000010')->'items'->0->'author'->>'finish',
  'silver', 'The second member sees the saved look alongside the first member’s reply');
select is(public.read_network_feed_v1(p_post_id => 'ded00000-0000-4000-8000-000000000010')->'items'->0->'author'->>'portrait',
  '/assets/degen/v5/starter-no-change-head.webp', 'Replies carry the same Workshop portrait');
select public.block_player(current_setting('test.deoen.writer'));
select is(jsonb_array_length(public.read_network_feed_v1(p_post_id => 'ded00000-0000-4000-8000-000000000010')->'items'), 0,
  'A blocked member’s reply is hidden by existing moderation');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"destination-client","sub":"ded00000-0000-4000-8000-000000000001"}',true);
select throws_ok($$select public.save_my_deoen_v1('sepia', '')$$,'42501','Sign in to use the Network feed',
  'A destination token cannot change a Network look');

select * from finish();
rollback;
