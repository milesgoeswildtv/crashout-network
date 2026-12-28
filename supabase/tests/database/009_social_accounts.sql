begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select throws_ok(
  $$insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data)
    values (gen_random_uuid(),'rejected-signup@example.test','{"provider":"email"}','{"provider":"discord"}')$$,
  '42501','Continue with Discord or Telegram','Email signup cannot mimic a Discord provider in user metadata');
select lives_ok(
  $$insert into auth.users(id,raw_app_meta_data) values (gen_random_uuid(),'{"provider":"custom:telegram"}')$$,
  'Telegram can provision a new Network account without an email');
select throws_ok(
  $$select public.custom_access_token_hook('{"authentication_method":"password","claims":{"app_metadata":{"provider":"discord"}}}')$$,
  '42501','Continue with Discord or Telegram','Password login cannot issue a token even for a linked Discord account');
select throws_ok(
  $$select public.custom_access_token_hook('{"authentication_method":"magiclink","claims":{"app_metadata":{"provider":"discord"}}}')$$,
  '42501','Continue with Discord or Telegram','An email link cannot issue a token');
select throws_ok(
  $$select public.custom_access_token_hook('{"authentication_method":"token_refresh","claims":{"app_metadata":{"provider":"email"}}}')$$,
  '42501','Continue with Discord or Telegram','Email-only sessions cannot renew');
select lives_ok(
  $$select public.custom_access_token_hook('{"authentication_method":"oauth","claims":{"app_metadata":{"provider":"custom:telegram"},"role":"authenticated"}}')$$,
  'A Telegram-authenticated browser can receive a Network token');
select is(
  public.custom_access_token_hook('{"authentication_method":"oauth_provider/authorization_code","claims":{"app_metadata":{"provider":"discord"},"role":"authenticated","client_id":"guest-list"}}')->'claims'->>'role',
  'crashout_oauth_client','Destination OAuth tokens remain isolated');
select ok(not exists(select from public.network_destination_catalog_v1 where slug='guest-list'),
  'The archived game is absent from the public catalog');
select ok((select website_network_sign_in and launch_mode='standalone' from public.network_destination_catalog_v1 where slug='poker'),
  'Direct website launch supports its configured Network sign-in');
select is((select launch_url from public.network_destination_catalog_v1 where slug='poker'),
  'https://foldedpoker.com/','The directory opens the verified poker origin');
update public.network_destinations set availability_override='maintenance' where slug='poker';
select ok((select launch_url is null from public.network_destination_catalog_v1 where slug='poker'),
  'Staff can suspend standalone access through the existing availability control');
select * from finish();
rollback;
