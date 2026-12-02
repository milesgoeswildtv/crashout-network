begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values
  ('eeeeeeee-0000-4000-8000-000000000001','{"provider":"discord"}','{"username":"hangout_writer"}'),
  ('eeeeeeee-0000-4000-8000-000000000002','{"provider":"discord"}','{"username":"hangout_reader"}'),
  ('eeeeeeee-0000-4000-8000-000000000003','{"provider":"discord"}','{"username":"hangout_admin"}');
update public.user_roles set role='admin' where user_id='eeeeeeee-0000-4000-8000-000000000003';
select set_config('test.hangout.target',(select player_id from public.profiles
  where id='eeeeeeee-0000-4000-8000-000000000002'),true);

set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"eeeeeeee-0000-4000-8000-000000000003"}',true);
select lives_ok($$
  insert into public.network_events(id,kind,title,description,starts_at,ends_at) values
    ('eeeeeeee-0000-4000-8000-000000000011','giveaway','Test giveaway','Details',now()+interval '1 hour',now()+interval '2 hours'),
    ('eeeeeeee-0000-4000-8000-000000000012','event','Past event','Details',now()-interval '2 hours',now()-interval '1 hour')
$$,'An administrator can publish upcoming and past events');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"eeeeeeee-0000-4000-8000-000000000001"}',true);
select throws_ok($$insert into public.network_events(kind,title,description,starts_at,ends_at)
  values ('event','Unauthorized','Details',now(),now()+interval '1 hour')$$,
  '42501','new row violates row-level security policy for table "network_events"','A player cannot publish an event');
select lives_ok($$insert into public.network_event_rsvps(event_id) values('eeeeeeee-0000-4000-8000-000000000011')$$,'A player can lock in');
select throws_ok($$insert into public.network_event_rsvps(event_id) values('eeeeeeee-0000-4000-8000-000000000012')$$,
  '42501','new row violates row-level security policy for table "network_event_rsvps"','Past events cannot be accepted');
select is((select count(*) from public.network_event_rsvps),1::bigint,'The member can see their itinerary');
select set_config('test.hangout.challenge',public.send_network_challenge_v1(
  current_setting('test.hangout.target'),'guest-list','See you in The Ø')::text,true);
select throws_ok($$select public.respond_network_challenge_v1(current_setting('test.hangout.challenge')::uuid, true)$$,
  '22023','This challenge is no longer available','The sender cannot accept their own challenge');
select throws_ok($$select public.send_network_challenge_v1(current_setting('test.hangout.target'),'guest-list','Duplicate')$$,
  '22023','You already sent this player a pending challenge for this game','Duplicate pending invites are rejected');
select set_config('test.hangout.path','eeeeeeee-0000-4000-8000-000000000001/eeeeeeee-0000-4000-8000-000000000021.webm',true);
select lives_ok($$insert into storage.objects(bucket_id,name) values('network-clips',current_setting('test.hangout.path'))$$,
  'A player can upload inside their own clip path');
select set_config('test.hangout.clip',public.publish_network_clip_v1('Private clip','friends',current_setting('test.hangout.path'))::text,true);
select is((select count(*) from storage.objects where bucket_id='network-clips' and name=current_setting('test.hangout.path')),1::bigint,
  'The poster has storage read access after publication');
select ok(public.read_network_royalty_v1()->'clip'='null'::jsonb,'Friends-only clips are excluded from Royalty');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"eeeeeeee-0000-4000-8000-000000000002"}',true);
select is((select count(*) from public.network_event_rsvps),0::bigint,'Another player cannot see the member itinerary');
select is((select count(*) from storage.objects where bucket_id='network-clips' and name=current_setting('test.hangout.path')),0::bigint,
  'Another player cannot read an ineligible clip');
select is(public.read_network_challenges_v1()->0->>'status','pending','The recipient sees the challenge');
select lives_ok($$select public.respond_network_challenge_v1(current_setting('test.hangout.challenge')::uuid, true)$$,
  'The recipient can accept the challenge');
select is(public.read_network_challenges_v1()->0->>'status','accepted','Acceptance persists');

select set_config('request.jwt.claims','{"role":"authenticated","aud":"destination-client","sub":"eeeeeeee-0000-4000-8000-000000000002"}',true);
select is((select count(*) from public.network_events),0::bigint,'Destination tokens cannot read the events API');
select throws_ok($$select public.read_network_royalty_v1()$$,'42501','Sign in to use the Network feed','Destination tokens cannot view Royalty');

select * from finish();
rollback;
