begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values
 ('4a465044-320e-4f36-9da3-50242804516d','{"provider":"discord"}','{"username":"host_fixture","display_name":"Host Fixture"}'),
 ('4a465044-320e-4f36-9da3-50242804516e','{"provider":"discord"}','{"username":"guest_fixture","display_name":"Guest Fixture"}');

select ok(not has_table_privilege('authenticated','public.poker_host_orders','select'), 'buyers cannot read the private Stripe ledger');
select ok(not has_function_privilege('authenticated','public.prepare_poker_host_order(uuid)','execute'), 'buyers cannot reserve in the database directly');
select ok(not has_function_privilege('authenticated','public.update_poker_host_order(uuid,uuid,text,text,text)','execute'), 'buyers cannot award themselves a host pass');
select set_config('request.jwt.claim.sub','4a465044-320e-4f36-9da3-50242804516d',true);
create temporary table fixture as
 select public.prepare_poker_host_order('4a465044-320e-4f36-9da3-50242804516d')->>'id' id;
select is(public.prepare_poker_host_order('4a465044-320e-4f36-9da3-50242804516d')->>'id',
 (select id from fixture), 'repeat reservation reuses one pending order');
select is(public.my_poker_host_access(),false,'a pending checkout confers no access');
select is(public.update_poker_host_order((select id::uuid from fixture),
 '4a465044-320e-4f36-9da3-50242804516d','paid','cs_fixture','pi_fixture')->>'status','paid','verified payment grants host access');
select is(public.my_poker_host_access(),true,'the same account reads the paid entitlement');
select set_config('request.jwt.claim.sub','4a465044-320e-4f36-9da3-50242804516e',true);
select is(public.my_poker_host_access(),false,'another Network account does not inherit access');
select public.update_poker_host_order((select id::uuid from fixture),
 '4a465044-320e-4f36-9da3-50242804516d','refunded',null,'pi_fixture');
select is(public.update_poker_host_order((select id::uuid from fixture),
 '4a465044-320e-4f36-9da3-50242804516d','paid','cs_fixture','pi_fixture')->>'status','refunded','a late replay cannot restore a refunded purchase');
select * from finish();
rollback;
