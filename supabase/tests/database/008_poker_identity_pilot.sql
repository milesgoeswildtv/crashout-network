begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users(id, email, raw_app_meta_data) values
  ('88888888-0000-4000-8000-000000000001','pilot-one@example.test','{"provider":"discord"}'),
  ('88888888-0000-4000-8000-000000000002','pilot-two@example.test','{"provider":"discord"}'),
  ('88888888-0000-4000-8000-000000000003','expired-pilot@example.test','{"provider":"discord"}');

insert into destination_verification.poker_identity_pilots (user_id, external_player_id, approved_at, expires_at)
values
  ('88888888-0000-4000-8000-000000000001', 'poker-pilot-one', now(), now() + interval '1 hour'),
  ('88888888-0000-4000-8000-000000000003', 'expired-poker-pilot', now() - interval '2 hours', now() - interval '1 hour');

select ok(not has_schema_privilege('authenticated','destination_verification','USAGE'), 'Players cannot access pilot approvals');
select ok(not has_schema_privilege('service_role','destination_verification','USAGE'), 'The claim gateway cannot issue pilot approvals');
select ok(not has_function_privilege('authenticated','public.claim_destination_identity(public.game_key,uuid,text)','EXECUTE'), 'Players cannot call the claim RPC');
select is((select availability from public.network_destination_catalog_v1 where slug='poker'),
  'available', 'The Poker site is discoverable through its separate launch URL');
select is((select launch_mode from public.network_destination_catalog_v1 where slug='poker'),
  'standalone', 'The pilot does not promote Poker Network sign-in');

insert into public.destination_link_sessions (game_key,user_id,flow,token_hash)
values ('poker','88888888-0000-4000-8000-000000000001','existing',
  encode(digest(convert_to(repeat('b',64),'UTF8'),'sha256'),'hex'));

set local role service_role;
select throws_ok(
  $$select public.complete_destination_link('poker',repeat('b',64),'poker-pilot-one')$$,
  '28000','Destination link proof is invalid, expired, already used, or for another destination',
  'A legacy proof cannot use the OIDC pilot approval');
select throws_ok(
  $$select public.claim_destination_identity('poker','88888888-0000-4000-8000-000000000002','unapproved-pair')$$,
  '55000','Destination is not ready for identity claims','A Poker claim requires an approval');
select throws_ok(
  $$select public.claim_destination_identity('poker','88888888-0000-4000-8000-000000000001','different-poker-player')$$,
  '55000','Destination is not ready for identity claims','Approval is bound to the existing destination account');
select throws_ok(
  $$select public.claim_destination_identity('poker','88888888-0000-4000-8000-000000000002','poker-pilot-one')$$,
  '55000','Destination is not ready for identity claims','Approval is bound to the exact Crashout account');
select throws_ok(
  $$select public.claim_destination_identity('poker','88888888-0000-4000-8000-000000000003','expired-poker-pilot')$$,
  '55000','Destination is not ready for identity claims','Expired pair approvals are rejected');
select throws_ok(
  $$select public.claim_destination_identity('realms','88888888-0000-4000-8000-000000000001','poker-pilot-one')$$,
  '55000','Destination is not ready for identity claims','The Poker pilot cannot authorize another destination');
select is(
  public.claim_destination_identity('poker','88888888-0000-4000-8000-000000000001','poker-pilot-one')->>'already_linked',
  'false','An approved pair can complete a first-time claim');
select is(
  public.claim_destination_identity('poker','88888888-0000-4000-8000-000000000001','poker-pilot-one')->>'already_linked',
  'true','A repeat claim is idempotent for the approved pair');

reset role;
select ok((select consumed_at is null from public.destination_link_sessions where game_key='poker'),
  'The legacy proof stays unconsumed while Poker awaits its adapter');
select is((select count(*) from public.game_links where game_key='poker' and external_player_id='poker-pilot-one'),
  1::bigint, 'The pilot creates one normal destination link');
select is((select count(*) from public.audit_log where action='destination.sso_pilot_identity_claimed'),
  1::bigint, 'The first pilot claim is recorded separately in the audit log');

update public.destination_integrations set integration_state='maintenance' where game_key='poker';
set local role service_role;
select throws_ok(
  $$select public.claim_destination_identity('poker','88888888-0000-4000-8000-000000000001','poker-pilot-one')$$,
  '55000','Destination is not ready for identity claims','Maintenance suspends the pilot');

reset role;
update public.destination_integrations set integration_state='disabled' where game_key='poker';
set local role service_role;
select throws_ok(
  $$select public.claim_destination_identity('poker','88888888-0000-4000-8000-000000000001','poker-pilot-one')$$,
  '55000','Destination is not ready for identity claims','A disabled destination cannot pilot claims');

reset role;
update public.destination_integrations
  set integration_state='ready', enabled=true, launch_url='https://arcade.example.test/'
  where game_key='shyst';
set local role service_role;
select is(
  public.claim_destination_identity('shyst','88888888-0000-4000-8000-000000000002','shyst-ready-control')->>'linked',
  'true','A publicly ready destination retains its ordinary claim flow');
reset role;

select * from finish();
rollback;
