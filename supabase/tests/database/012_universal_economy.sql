begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select is((select enabled from economy.settings),false,'economy starts paused until an authorized configuration');
select is((select currency_name from economy.settings),null,'no currency branding has been invented');
select is((select count(*) from economy.listings),0::bigint,'no production merch or prices are seeded');
select is((select count(*) from economy.missions),0::bigint,'no production missions or rewards are seeded');
select ok(not has_table_privilege('authenticated','economy.accounts','UPDATE'),'browser cannot update a balance');
select ok(not has_table_privilege('authenticated','economy.events','INSERT'),'browser cannot write game activity');
select ok(not has_table_privilege('authenticated','economy.entitlement_grants','SELECT'),'direct inventory reads are denied');
select ok(not has_function_privilege('authenticated','public.economy_game_v1(text,text,text,uuid,jsonb,uuid)','EXECUTE'),'game RPC is service-only');
select ok(not has_function_privilege('authenticated','public.purchase_shop_product(uuid,integer)','EXECUTE'),'legacy spend is retired');
select ok(not has_table_privilege('service_role','public.game_wallets','UPDATE'),'legacy wallets are archived for API roles');

insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values
 ('ec010000-0000-4000-8000-000000000001','economy-one@example.test','{"provider":"discord"}','{}'),
 ('ec010000-0000-4000-8000-000000000002','economy-two@example.test','{"provider":"discord"}','{}'),
 ('ec010000-0000-4000-8000-000000000003','economy-admin@example.test','{"provider":"discord"}','{}');
update public.user_roles set role='admin' where user_id='ec010000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"ec010000-0000-4000-8000-000000000001","role":"authenticated","aud":"authenticated"}',true);
select throws_ok('select public.economy_admin_read_v1()', '42501','Economy administrator access required','player cannot see economy administration');
select throws_ok($sql$select public.economy_admin_write_v1('settings','{}')$sql$, '42501','Economy administrator access required','player cannot configure currency');
select is(public.economy_account_v1()->>'balance','0','player sees authoritative empty balance while paused');
select set_config('request.jwt.claims','{"sub":"ec010000-0000-4000-8000-000000000001","role":"authenticated","aud":"external-client"}',true);
select throws_ok('select public.economy_account_v1()', '42501','Network sign-in required','destination identity token cannot call a player RPC');
select set_config('request.jwt.claims','{"sub":"ec010000-0000-4000-8000-000000000003","role":"authenticated","aud":"authenticated"}',true);
select is(public.economy_admin_write_v1('settings','{"name":"Fixture Credits","symbol":"T","enabled":true,"initial":"0","daily_cap":"10"}')->>'ok','true','staff can approve test settings');
select is(public.economy_admin_write_v1('grant','{"player":"ec010000-0000-4000-8000-000000000001","amount":"100","reason":"Economy lifecycle fixture","request":"ec010000-0000-4000-8000-000000000004"}')->'result'->>'balance','100','staff grant uses central ledger');
select is(public.economy_admin_write_v1('grant','{"player":"ec010000-0000-4000-8000-000000000001","amount":"100","reason":"Economy lifecycle fixture","request":"ec010000-0000-4000-8000-000000000004"}')->'result'->>'balance','100','same grant reference does not pay twice');
reset role;

insert into economy.items(key,name,category,state,acquisition,released_at) values
 ('test-border','Fixture Profile Border','profile-borders','released','multiple',now()),
 ('test-badge','Fixture Badge','badges','released','store',now()),
 ('test-title','Fixture Title','titles','released','mission',now()),
 ('test-extra','Fixture Emblem','badges','released','store',now()),
 ('test-draft','Fixture Draft','badges','draft','store',now());
insert into economy.compatibility(item,experience,category,slot,asset_key,asset_version,active) values
 ('test-border','network','profile-borders','border','fixture-border',1,true),
 ('test-badge','network','badges','badge','fixture-badge',1,true),
 ('test-title','network','titles','title','fixture-title',1,true);
insert into economy.listings(id,name,price,state,stock) values
 ('ec010000-0000-4000-8000-000000000010','Fixture Border',40,'published',1),
 ('ec010000-0000-4000-8000-000000000011','Fixture Bundle',70,'published',3),
 ('ec010000-0000-4000-8000-000000000012','Fixture Draft Listing',5,'published',1),
 ('ec010000-0000-4000-8000-000000000013','Fixture Expensive',999,'published',1),
 ('ec010000-0000-4000-8000-000000000014','Fixture Rollback',15,'published',1);
insert into economy.listing_items values
 ('ec010000-0000-4000-8000-000000000010','test-border'),
 ('ec010000-0000-4000-8000-000000000011','test-border'),
 ('ec010000-0000-4000-8000-000000000011','test-badge'),
 ('ec010000-0000-4000-8000-000000000012','test-draft'),
 ('ec010000-0000-4000-8000-000000000013','test-badge'),
 ('ec010000-0000-4000-8000-000000000014','test-extra');

set local role anon;
select is(jsonb_array_length(public.economy_catalog_v1()->'listings'),4,'anonymous catalog omits draft item listings');
select is(public.economy_catalog_v1()->'listings'->0->>'state','published','catalog contains published listings');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"ec010000-0000-4000-8000-000000000001","role":"authenticated","aud":"authenticated"}',true);
select is(public.economy_buy_v1('ec010000-0000-4000-8000-000000000010',0,'ec010000-0000-4000-8000-000000000021')->>'error',
 'listing_changed','server rejects stale quotes');
select is(public.economy_buy_v1('ec010000-0000-4000-8000-000000000013',1,'ec010000-0000-4000-8000-000000000021')->>'error',
 'insufficient_balance','server independently checks the balance');
select is(public.economy_account_v1()->>'balance','100','invalid purchase leaves the balance unchanged');
select is(public.economy_buy_v1('ec010000-0000-4000-8000-000000000010',1,'ec010000-0000-4000-8000-000000000021')->>'ok',
 'true','purchase succeeds at current price');
select is(public.economy_buy_v1('ec010000-0000-4000-8000-000000000010',1,'ec010000-0000-4000-8000-000000000021')->>'replayed',
 'true','purchase replay returns the recorded result even when sold out');
select is(public.economy_buy_v1('ec010000-0000-4000-8000-000000000011',1,'ec010000-0000-4000-8000-000000000021')->>'error',
 'request_conflict','idempotency key cannot be reassigned to another purchase');
select is(public.economy_buy_v1('ec010000-0000-4000-8000-000000000011',1,'ec010000-0000-4000-8000-000000000022')->>'error',
 'already_owned','partially owned permanent bundles do not charge');
select is(public.economy_account_v1()->>'balance','60','only one debit is posted');
select is(public.economy_account_v1()->'inventory'->0->'item'->>'key','test-border','purchase persists independently of listing');
select is(public.economy_equip_v1('network','title','test-border')->>'error','item_incompatible_or_unowned','wrong slot rejected');
select is(public.economy_equip_v1('network','border','test-border')->>'ok','true','owned compatible item can be equipped');
select set_config('request.jwt.claims','{"sub":"ec010000-0000-4000-8000-000000000002","role":"authenticated","aud":"authenticated"}',true);
select is(jsonb_array_length(public.economy_account_v1()->'inventory'),0,'a different account sees no foreign entitlements');
select is(public.economy_equip_v1('network','border','test-border')->>'error','item_incompatible_or_unowned','unowned cosmetic cannot be equipped');
reset role;

create function pg_temp.fail_entitlement() returns trigger language plpgsql as $$begin raise exception 'fixture rollback'; end$$;
create trigger economy_test_rollback before insert on economy.entitlement_grants for each row
  when (new.item='test-extra') execute function pg_temp.fail_entitlement();
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"ec010000-0000-4000-8000-000000000001","role":"authenticated","aud":"authenticated"}',true);
select throws_ok($sql$select public.economy_buy_v1('ec010000-0000-4000-8000-000000000014',1,'ec010000-0000-4000-8000-000000000026')$sql$,
 'P0001','fixture rollback','entitlement failure rolls the entire purchase back');
select is(public.economy_account_v1()->>'balance','60','failed entitlement leaves the original balance');
reset role;
drop trigger economy_test_rollback on economy.entitlement_grants;
select is((select stock from economy.listings where id='ec010000-0000-4000-8000-000000000014'),1::bigint,'stock survived the aborted transaction');

update economy.experiences set status='ready',missions=true where key='guest-list';
insert into economy.experience_categories values ('guest-list','profile-borders');
insert into economy.slots values ('guest-list','border','Profile border','profile-borders');
insert into economy.compatibility(item,experience,category,slot,asset_key,asset_version,active) values
 ('test-border','guest-list','profile-borders','border','guest-fixture-border',2,true);
insert into economy.adapter_credentials values ('guest-list',repeat('a',64),'ec010000-0000-4000-8000-000000000005');
select is(public.economy_game_v1('guest-list',repeat('a',64),'snapshot','ec010000-0000-4000-8000-000000000001')->>'error',
 'unlinked_account','adapter cannot read a player who has never bound to the experience');
select is(public.economy_game_v1('guest-list',repeat('a',64),'bind','ec010000-0000-4000-8000-000000000001',null,
 'ec010000-0000-4000-8000-000000000006')->>'error','identity_proof_rejected','binding rejects a different OIDC client audience');
select is(public.economy_game_v1('guest-list',repeat('a',64),'bind','ec010000-0000-4000-8000-000000000001',null,
 'ec010000-0000-4000-8000-000000000005')->>'bound','true','registered OIDC client can bind its verified user');

select is(public.economy_game_v1('guest-list',repeat('b',64),'snapshot','ec010000-0000-4000-8000-000000000001')->>'error',
 'adapter_unauthorized','unknown adapter credential rejected');
select is(public.economy_game_v1('killer-among-us',repeat('a',64),'snapshot','ec010000-0000-4000-8000-000000000001')->>'error',
 'adapter_unauthorized','credential cannot be used for another game');
select is(public.economy_game_v1('guest-list',repeat('a',64),'snapshot','ec010000-0000-4000-8000-000000000001')->'entitlements'->'inventory'->0->'asset'->>'key',
 'guest-fixture-border','existing owner gains a new cross-game representation');
select is(public.economy_game_v1('guest-list',repeat('a',64),'snapshot','ec010000-0000-4000-8000-000000000001')->'entitlements'->>'balance',
 null,'game snapshots do not disclose account balance');

update economy.event_types set enabled=true,earning=2 where experience='guest-list' and code='match_completed';
insert into economy.missions(id,key,title,track,experience,state,starts_at,currency) values
 ('ec010000-0000-4000-8000-000000000030','test-win','Fixture Win','game','guest-list','published',now()-interval '10 minutes',3),
 ('ec010000-0000-4000-8000-000000000031','test-rsvp','Fixture RSVP','network','network','published',now()-interval '10 minutes',0);
insert into economy.objectives(mission,step,label,code,experience,outcome,distinct_by,target) values
 ('ec010000-0000-4000-8000-000000000030',1,'Win a fixture match','match_completed','guest-list','win','match',1),
 ('ec010000-0000-4000-8000-000000000031',1,'Lock in a fixture event','event_rsvp','network',null,'event_id',1);
insert into economy.mission_items values
 ('ec010000-0000-4000-8000-000000000030','test-title');
select is(public.economy_game_v1('guest-list',repeat('a',64),'event','ec010000-0000-4000-8000-000000000001',
 jsonb_build_object('code','match_completed','reference','different-id','occurred_at',now(),
   'context',jsonb_build_object('match_id','fixture-final','outcome','win')))->>'error',
 'invalid_match_reference','mismatched authoritative match reference is rejected');
select is(public.economy_game_v1('guest-list',repeat('a',64),'event','ec010000-0000-4000-8000-000000000001',
 jsonb_build_object('code','match_completed','reference','fixture-final','occurred_at',now(),
   'context',jsonb_build_object('match_id','fixture-final','outcome','win')))->>'earned',
 '2','authorized match event uses central earning definition');
select is(public.economy_game_v1('guest-list',repeat('a',64),'event','ec010000-0000-4000-8000-000000000001',
 jsonb_build_object('code','match_completed','reference','fixture-final','occurred_at',now(),
   'context',jsonb_build_object('match_id','fixture-final','outcome','win')))->>'replayed',
 'true','same terminal event cannot earn or increment again');
select is((select total from economy.progress where run in
 (select id from economy.runs where mission='ec010000-0000-4000-8000-000000000030')),1,'mission records exactly one contribution');
select is((select count(*) from public.notifications where user_id='ec010000-0000-4000-8000-000000000001' and title='Mission complete'),
 1::bigint,'mission completion creates an existing inbox notification');
select set_config('test.economy.run',(select id::text from economy.runs where mission='ec010000-0000-4000-8000-000000000030'),true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"ec010000-0000-4000-8000-000000000002","role":"authenticated","aud":"authenticated"}',true);
select is(public.economy_claim_v1(current_setting('test.economy.run')::uuid)->>'error','mission_not_found','another user cannot access mission rewards');
select set_config('request.jwt.claims','{"sub":"ec010000-0000-4000-8000-000000000001","role":"authenticated","aud":"authenticated"}',true);
select is(public.economy_claim_v1(current_setting('test.economy.run')::uuid)->>'currency','3','manual claim grants configured currency');
select is(public.economy_claim_v1(current_setting('test.economy.run')::uuid)->>'replayed','true','claim is idempotent');
select is(public.economy_account_v1()->>'balance','65','gameplay and mission rewards reconcile with purchase');
select is(jsonb_array_length(public.economy_account_v1()->'inventory'),2,'currency and item reward granted together');
reset role;

update economy.objectives set context_filter='{"event_id":"ec010000-0000-4000-8000-000000000035"}'
  where mission='ec010000-0000-4000-8000-000000000031';
select economy.record_event('ec010000-0000-4000-8000-000000000001','network','event_rsvp','wrong-event',now(),
 '{"event_id":"ec010000-0000-4000-8000-000000000036"}');
select is((select count(*) from economy.progress p join economy.runs r on r.id=p.run
  where r.mission='ec010000-0000-4000-8000-000000000031'),0::bigint,'unrelated Network event does not progress this event-specific objective');
insert into public.network_events(id,kind,title,description,starts_at,ends_at)
 values('ec010000-0000-4000-8000-000000000035','giveaway','Fixture Side Quest','Local QA',now()+interval '1 hour',now()+interval '2 hours');
insert into public.network_event_rsvps(user_id,event_id)
 values('ec010000-0000-4000-8000-000000000001','ec010000-0000-4000-8000-000000000035');
set local role authenticated;
select is((select m->>'status' from jsonb_array_elements(public.economy_missions_v1()) m where m->>'key'='test-rsvp'),
 'claimable','real Network RSVP outbox produces mission progress');
reset role;
select is((select count(*) from economy.network_event_outbox),0::bigint,'processed outbox entry is consumed');
select is((select window_end from economy.period(row(null,'period',1,'Period','','daily','daily',null,
 'published','2026-01-01'::timestamptz,null,false,false,false,0,0)::economy.missions,'2026-03-08T21:00:00-07'::timestamptz)),
 '2026-03-10T00:00:00Z'::timestamptz,'daily reset is UTC across daylight-saving boundaries');
select is((select window_start from economy.period(row(null,'period',1,'Period','','weekly','weekly',null,
 'published','2026-01-01'::timestamptz,null,false,false,false,0,0)::economy.missions,'2026-03-11T14:00:00Z'::timestamptz)),
 '2026-03-09T00:00:00Z'::timestamptz,'weekly reset is Monday at 00:00 UTC');
update economy.runs set window_end=now()-interval '1 second' where mission='ec010000-0000-4000-8000-000000000031';
select is((select economy.claim(user_id,id)->>'error' from economy.runs where mission='ec010000-0000-4000-8000-000000000031'),
 'mission_expired','expired completion cannot pay out');

insert into public.game_wallets(id,user_id,game_key,currency_code,balance)
 values ('ec010000-0000-4000-8000-000000000040','ec010000-0000-4000-8000-000000000001','shyst','FIXTURE',12);
insert into public.wallet_ledger(wallet_id,delta,reason,idempotency_key)
 values('ec010000-0000-4000-8000-000000000040',12,'fixture-legacy','fixture-legacy');
insert into public.shop_products(id,game_key,sku,name,currency_code,price,item_type,item_key)
 values('ec010000-0000-4000-8000-000000000041','shyst','LEGACY_FIXTURE','Fixture archived item','FIXTURE',6,'cosmetic','legacy-fixture');
insert into public.player_inventory(user_id,game_key,product_id,item_key,item_type,quantity)
 values('ec010000-0000-4000-8000-000000000001','shyst','ec010000-0000-4000-8000-000000000041','legacy-fixture','cosmetic',2);
select economy.import_inventory('ec010000-0000-4000-8000-000000000001');
select economy.import_inventory('ec010000-0000-4000-8000-000000000001');
select is((select quantity::text from economy.owned where item='legacy-ec010000-0000-4000-8000-000000000041'),
 '2','legacy ownership import keeps the original quantity without duplication');
select throws_ok($sql$select economy.reconcile_wallet('ec010000-0000-4000-8000-000000000003','ec010000-0000-4000-8000-000000000040',11,1,1,'Approved fixture reconciliation')$sql$,
 'P0001','Legacy balance changed','stale reconciliation refuses to transfer');
select is(economy.reconcile_wallet('ec010000-0000-4000-8000-000000000003','ec010000-0000-4000-8000-000000000040',12,1,2,
 'Approved fixture reconciliation')->>'credited','6','explicit integer conversion credits the legacy balance');
select is(economy.reconcile_wallet('ec010000-0000-4000-8000-000000000003','ec010000-0000-4000-8000-000000000040',12,1,2,
 'Approved fixture reconciliation')->>'credited','6','same legacy wallet receipt is replay safe');
select is((select balance from public.game_wallets where id='ec010000-0000-4000-8000-000000000040'),12::bigint,'legacy source stays available for reconciliation');
select is((select sum(delta)::text from economy.ledger where kind='migration'),'6','only one conversion credit exists');
select is((select economy.admin_refund(id,'Approved fixture refund')->>'replayed' from economy.purchases where listing='ec010000-0000-4000-8000-000000000010'),
 'false','refund posts a compensating entry and revokes the purchase grant');
select is((select economy.admin_refund(id,'Approved fixture refund')->>'replayed' from economy.purchases where listing='ec010000-0000-4000-8000-000000000010'),
 'true','refund is idempotent');
select is((select count(*) from economy.loadouts where item='test-border'),0::bigint,'refunded and unowned item is unequipped');
select is((select balance::text from economy.accounts where user_id='ec010000-0000-4000-8000-000000000001'),
 (select sum(delta)::text from economy.ledger where user_id='ec010000-0000-4000-8000-000000000001'),'balance reconciles to the ledger after mixed operations');
-- Cross-game recurrence, objective order, automatic reward and earning caps.
update economy.experiences set status='ready',missions=true where key='killer-among-us';
update economy.event_types set enabled=true where experience='killer-among-us' and code='match_completed';
insert into economy.missions(id,key,title,track,recurrence,sequential,auto_claim,state,starts_at,currency) values
 ('ec010000-0000-4000-8000-000000000050','cross-fixture','Fixture two games','cross-game','daily',true,true,
   'published',date_trunc('day',now(),'UTC')-interval '2 days',1);
insert into economy.objectives(mission,step,label,code,experience,distinct_by,target) values
 ('ec010000-0000-4000-8000-000000000050',1,'Finish a fight','match_completed','guest-list','experience',1),
 ('ec010000-0000-4000-8000-000000000050',2,'Finish a match','match_completed','killer-among-us','experience',1);
insert into economy.runs(user_id,mission,window_start,window_end,completed_at,claimed_at) values
 ('ec010000-0000-4000-8000-000000000001','ec010000-0000-4000-8000-000000000050',
   date_trunc('day',now(),'UTC')-interval '1 day',date_trunc('day',now(),'UTC'),
   date_trunc('day',now(),'UTC')-interval '1 hour',date_trunc('day',now(),'UTC')-interval '1 hour');
select economy.record_event('ec010000-0000-4000-8000-000000000001','killer-among-us',
 'match_completed','cross-out-of-order',now(),'{"match_id":"cross-out-of-order"}');
select is((select count(*) from economy.contributions c join economy.runs r on r.id=c.run
 where r.mission='ec010000-0000-4000-8000-000000000050'),0::bigint,'later step cannot advance before the earlier objective');
select economy.record_event('ec010000-0000-4000-8000-000000000001','guest-list',
 'match_completed','cross-step-one',now(),'{"match_id":"cross-step-one"}');
select is((select count(*) from economy.runs where mission='ec010000-0000-4000-8000-000000000050'),
 2::bigint,'new UTC day starts a new run after the previous claim');
select economy.record_event('ec010000-0000-4000-8000-000000000001','killer-among-us',
 'match_completed','cross-step-two',now(),'{"match_id":"cross-step-two"}');
select is((select count(*) from economy.runs where mission='ec010000-0000-4000-8000-000000000050' and claimed_at is not null),
 2::bigint,'sequential cross-game completion automatically claims the current cycle');
select is((select count(*) from economy.ledger where kind='mission' and source='cross-fixture'),
 1::bigint,'automatic reward posts exactly once in the shared ledger');
select is(economy.record_event('ec010000-0000-4000-8000-000000000001','guest-list',
 'match_completed','cap-reached',now(),'{"match_id":"cap-reached"}')->>'earned',
 '2','last earning may reach the daily cap exactly');
select is(economy.record_event('ec010000-0000-4000-8000-000000000001','guest-list',
 'match_completed','over-cap',now(),'{"match_id":"over-cap"}')->>'earned',
 '0','further gameplay cannot earn above the daily cap');

insert into economy.missions(id,key,title,track,state,starts_at)
  values('ec010000-0000-4000-8000-000000000051','retired-fixture','Retired fixture','network','retired',now()-interval '1 day');
insert into economy.runs(user_id,mission,window_start,window_end)
  values('ec010000-0000-4000-8000-000000000001','ec010000-0000-4000-8000-000000000051',
    now()-interval '1 day',now()+interval '1 day');
select is((select m->>'status' from jsonb_array_elements(economy.mission_payload('ec010000-0000-4000-8000-000000000001')) m
  where m->>'key'='retired-fixture'),'expired','an incomplete retired mission cannot render a claim action');
select * from finish();
rollback;
