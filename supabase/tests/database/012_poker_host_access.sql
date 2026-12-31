begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values
 ('4a465044-320e-4f36-9da3-50242804516d','{"provider":"discord"}','{"username":"host_fixture","display_name":"Host Fixture"}'),
 ('4a465044-320e-4f36-9da3-50242804516e','{"provider":"discord"}','{"username":"guest_fixture","display_name":"Guest Fixture"}'),
 ('4a465044-320e-4f36-9da3-50242804516f','{"provider":"discord"}','{"username":"price_fixture","display_name":"Price Fixture"}');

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
select is(public.prepare_poker_host_order_v2('4a465044-320e-4f36-9da3-50242804516d',500)->>'amount_cents',
 '2500','existing paid orders retain their original refund amount');
select is(public.prepare_poker_host_order_v2('4a465044-320e-4f36-9da3-50242804516d',500)->>'id',
 (select id from fixture),'a holder of the original pass does not need a new purchase');
select ok(not has_function_privilege('authenticated','public.prepare_poker_host_order_v2(uuid,integer)','execute'),
 'only the checkout service can create a priced order');
select is(public.prepare_poker_host_order_v2('4a465044-320e-4f36-9da3-50242804516e',500)->>'amount_cents',
 '500','new orders record $5 USD');
select is(public.prepare_poker_host_order_v2('4a465044-320e-4f36-9da3-50242804516e',2500)->>'amount_cents',
 '500','retries preserve the amount attached to the pending order');
select ok(not has_function_privilege('authenticated','public.prepare_poker_host_order_v3(uuid,integer,text,text)','execute'),
 'only the checkout service can create an order with a Stripe Price');
select is(public.prepare_poker_host_order_v3('4a465044-320e-4f36-9da3-50242804516f',500,'price_Fixture','https://exchange.test')
 ->>'stripe_price_id','price_Fixture','new orders pin the Stripe Price');
select is(public.prepare_poker_host_order_v3('4a465044-320e-4f36-9da3-50242804516f',500,'price_Other','https://other.test')
 ->>'stripe_shop_origin','https://exchange.test','checkout retries preserve the original return origin');
select set_config('request.jwt.claim.sub','4a465044-320e-4f36-9da3-50242804516e',true);
select is(public.my_poker_host_access(),false,'another Network account does not inherit access');
select public.update_poker_host_order((select id::uuid from fixture),
 '4a465044-320e-4f36-9da3-50242804516d','refunded',null,'pi_fixture');
select is(public.update_poker_host_order((select id::uuid from fixture),
 '4a465044-320e-4f36-9da3-50242804516d','paid','cs_fixture','pi_fixture')->>'status','refunded','a late replay cannot restore a refunded purchase');
select * from finish();
rollback;
