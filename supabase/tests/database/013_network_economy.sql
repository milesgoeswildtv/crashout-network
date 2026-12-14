begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_temp;
select no_plan();

insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values
 ('e1000000-0000-4000-8000-000000000001','{"provider":"discord"}','{"username":"economy_a"}'),
 ('e1000000-0000-4000-8000-000000000002','{"provider":"discord"}','{"username":"economy_b"}'),
 ('e1000000-0000-4000-8000-000000000003','{"provider":"discord"}','{"username":"economy_admin"}');
update public.user_roles set role='superadmin' where user_id='e1000000-0000-4000-8000-000000000003';
create function pg_temp.as_member(p_id uuid,p_audience text default 'authenticated') returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',p_id,'role','authenticated','aud',p_audience)::text,true)
$$;

select is(network_economy.threshold(50,500,25),53900::bigint,'Level 50 threshold');
select is(network_economy.threshold(25,500,25),18900::bigint,'Level 25 threshold');
select is(network_economy.threshold(1,500,25),0::bigint,'Level 1 threshold');
select ok(not has_function_privilege('authenticated','public.network_receive_event_v1(text,text,integer,text,text,text,timestamptz,text,jsonb)','execute'),
 'Member cannot submit authenticated gameplay events');
select ok(not has_function_privilege('anon','public.network_purchase_v1(uuid,uuid,bigint)','execute'),'Guest cannot purchase');
select ok(not has_schema_privilege('authenticated','network_economy','usage'),'Economy internals are inaccessible');

select pg_temp.as_member('e1000000-0000-4000-8000-000000000001');
select is(public.network_economy_config_v1() #> '{rep_catalog,ranks}','[]'::jsonb,'Disabled economy hides the REP roadmap');
update network_economy.settings set enabled=true;
update network_economy.sources set enabled=true where destination='killer-among-us';
update network_economy.event_types set verified=true where code in ('killer-among-us.match_completed','killer-among-us.match_won');
update network_economy.missions set state='active' where code in
 ('bad-company','creature-of-habit','chronically-online','first-offense','unemployed-behavior','the-problem','guilty-as-charged');
insert into network_economy.missions(code,name,description,category,destination,event_code,target,difficulty,coin,xp,state)
select 'economy-test-'||n,'QA daily '||n,'Finish a match.','daily','killer-among-us','killer-among-us.match_completed',3,'standard',100,150,'active'
from generate_series(1,4) n;

select lives_ok($$select public.network_member_economy_v1()$$,'Member snapshot and starter rewards load');
select is(public.network_economy_config_v1() #>> '{rep_catalog,ranks,0,name}','LURKER','REP catalog starts at the configured rank');
select is((public.network_economy_config_v1() #>> '{rep_catalog,ranks,0,to}')::integer,4,'REP rank range extends to the next threshold');
select ok(jsonb_array_length(public.network_economy_config_v1() #> '{rep_catalog,milestones}') > 0,'REP catalog exposes configured earned milestone items');
select ok(not exists(select from jsonb_array_elements(public.network_economy_config_v1() #> '{rep_catalog,milestones}') item
 where item ? 'acquired_at' or item ? 'equipped' or (item->>'placeholder')::boolean and item->>'preview' is not null),
 'REP catalog omits account ownership and placeholder artwork');

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select is(public.network_economy_config_v1() #>> '{rep_catalog,ranks,0,name}','LURKER',
 'Guest publishable key can load the REP catalog through the definer RPC');
select set_config('request.jwt.claims','{"role":"anon","sub":"e1000000-0000-4000-8000-000000000001","client_id":"game-client"}',true);
select is(public.network_economy_config_v1(),null::jsonb,'A subject or client identity cannot use the publishable-key path');
reset role;
select pg_temp.as_member('e1000000-0000-4000-8000-000000000001');


select is((select count(*) from network_economy.assignments where category='daily'),3::bigint,'Three available daily assignments');
select is((select count(*) from network_economy.assignments where category='weekly'),1::bigint,'One weekly assignment');
select ok(not exists(select from network_economy.assignments a join network_economy.missions m on m.id=a.mission
 where m.code='guilty-as-charged'),'Unverified and random-role-only mission excluded');
select is((select count(*) from network_economy.milestone_grants),2::bigint,'Starter avatar and title provisioned once');
select throws_ok($$select public.network_admin_read_v1('')$$,'42501','Administrator access required','Member cannot open operations');
select throws_ok($$select public.network_admin_save_v1('settings','{"enabled":true}','Test reason')$$,
 '42501','Administrator access required','Member cannot change configuration');

select lives_ok($$select public.network_reroll_v1((select id from network_economy.assignments where category='daily' limit 1))$$,
 'One eligible daily can be replaced');
select is((select count(*) from network_economy.assignments where category='daily' and replaced_at is null),3::bigint,'Reroll keeps three dailies');
select is((select count(distinct mission) from network_economy.assignments where category='daily'),4::bigint,'Reroll does not repeat any mission in the rotation');
select throws_ok($$select public.network_reroll_v1((select id from network_economy.assignments where category='daily' and replaced_at is null limit 1))$$,
 'P0001','Daily reroll already used','Second free reroll denied');

select is(public.network_receive_event_v1('killer-among-us','event-a',1,'killer-among-us.match_completed','match-a',
 'e1000000-0000-4000-8000-000000000001',now(),null,'{"mode":"lockdown-v3"}'),'accepted','Verified event ingested');
select is(public.network_receive_event_v1('killer-among-us','event-a',1,'killer-among-us.match_completed','match-a',
 'e1000000-0000-4000-8000-000000000001',now(),null,'{"mode":"lockdown-v3"}'),'duplicate','Stable ID replay is ignored');
select is(public.network_receive_event_v1('killer-among-us','event-copy',1,'killer-among-us.match_completed','match-a',
 'e1000000-0000-4000-8000-000000000001',now(),null,'{"mode":"lockdown-v3"}'),'duplicate','Semantic match replay is ignored');
select is(public.network_receive_event_v1('killer-among-us','event-a',1,'killer-among-us.match_completed','match-b',
 'e1000000-0000-4000-8000-000000000001',now(),null,'{"mode":"lockdown-v3"}'),'conflict','Event ID cannot be reused for a different match');
select is(public.network_receive_event_v1('killer-among-us','event-b',2,'killer-among-us.match_completed','match-b',
 'e1000000-0000-4000-8000-000000000001',now(),null,'{}'),'invalid','Unsupported schema version rejected');
select is(public.network_receive_event_v1('killer-among-us','event-b',1,'killer-among-us.match_completed','match-b',
 'e1000000-0000-4000-8000-000000000001',now()-interval '11 minutes',null,'{}'),'invalid','New stale event rejected');
select is(public.network_receive_event_v1('poker','event-b',1,'killer-among-us.match_completed','match-b',
 'e1000000-0000-4000-8000-000000000001',now(),null,'{}'),'source_disabled','Source cannot impersonate another game');
select is((select count(*) from network_economy.assignments where category='daily' and count=1),3::bigint,'One event advances all active matching dailies');
select is((select count(*) from network_economy.assignments where replaced_at is not null and count=0),1::bigint,'Replaced mission stays untouched');
update network_economy.assignments set expires_at=now()-interval '1 second'
 where id=(select id from network_economy.assignments where category='daily' and completed_at is null and replaced_at is null limit 1);
select is(public.network_receive_event_v1('killer-among-us','event-2',1,'killer-among-us.match_completed','match-2',
 'e1000000-0000-4000-8000-000000000001',now(),null,'{}'),'accepted','A rematch with its own match ID is eligible');
select is((select max(count) from network_economy.assignments where category='daily' and expires_at<now()),1,
 'An incomplete expired mission stops accumulating progress');
select network_economy.rotate('e1000000-0000-4000-8000-000000000002',
 (date_trunc('week',now() at time zone 'UTC')+interval '1 week') at time zone 'UTC');
select is((select count(*) from network_economy.assignments where category='daily'
 and user_id='e1000000-0000-4000-8000-000000000002'),3::bigint,'New UTC rotation assigns three new dailies');
select is((select rotation from network_economy.assignments where category='weekly'
 and user_id='e1000000-0000-4000-8000-000000000002'),(date_trunc('week',now() at time zone 'UTC')+interval '1 week')::date,
 'Weekly rotation starts on Monday UTC');


update network_economy.missions set coin=777 where code='first-offense';
update network_economy.assignments set expires_at=now()-interval '1 second' where user_id='e1000000-0000-4000-8000-000000000001' and mission=
  (select id from network_economy.missions where code='first-offense');
select is((public.network_claim_v1((select a.id from network_economy.assignments a join network_economy.missions m on m.id=a.mission
 where m.code='first-offense' and a.user_id='e1000000-0000-4000-8000-000000000001'))->>'coin')::integer,100,'Completed expired mission can claim its original reward snapshot');
select lives_ok($$select public.network_claim_v1((select a.id from network_economy.assignments a join network_economy.missions m on m.id=a.mission
 where m.code='first-offense' and a.user_id='e1000000-0000-4000-8000-000000000001'))$$,'Claim retry is idempotent');
select is((select balance from public.game_wallets where game_key is null),100::bigint,'One 100 CØIN credit');
select is((network_economy.rep('e1000000-0000-4000-8000-000000000001')->>'xp')::bigint,150::bigint,'XP credited once');
select pg_temp.as_member('e1000000-0000-4000-8000-000000000002');
select throws_ok($$select public.network_claim_v1((select a.id from network_economy.assignments a join network_economy.missions m on m.id=a.mission
 where m.code='first-offense' and a.user_id='e1000000-0000-4000-8000-000000000001'))$$,'P0001','Mission is unavailable or incomplete','Cross-account claim denied');

select pg_temp.as_member('e1000000-0000-4000-8000-000000000003');
select lives_ok($$select public.network_admin_save_v1('item',
 '{"sku":"QA-AVATAR","name":"QA Avatar","description":"A verified fixture","rarity":"common","category":"avatar","acquisition":"market","asset":"https://assets.example.test/avatar.png","published":true,"games":["killer-among-us","guest-list"]}',
 'Database verification')$$,'Admin can publish market configuration');
select lives_ok($$select public.network_admin_adjust_v1('e1000000-0000-4000-8000-000000000010',
 (select player_id from public.profiles where id='e1000000-0000-4000-8000-000000000001'),'xp',60000,null,'Test level crossing')$$,
 'Admin can apply audited progression correction');
select is((network_economy.rep('e1000000-0000-4000-8000-000000000001')->>'level')::int,50,'Level is capped at 50');
select is((network_economy.rep('e1000000-0000-4000-8000-000000000001')->>'xp')::bigint,60150::bigint,'XP beyond cap retained');
select is((select count(*) from network_economy.milestone_grants where user_id='e1000000-0000-4000-8000-000000000001'),14::bigint,
 'Every crossed milestone granted once');
select lives_ok($$select public.network_admin_read_v1('')$$,'Economy analytics loads');

select pg_temp.as_member('e1000000-0000-4000-8000-000000000001');
select throws_ok($$select public.network_purchase_v1((select id from public.shop_products where sku='QA-AVATAR'),
 'e1000000-0000-4000-8000-000000000020',500)$$,'P0001','Insufficient CØIN','Purchase rejects insufficient balance');
select is((select count(*) from public.shop_purchases where request_id is not null),0::bigint,'Insufficient balance transaction rolls back');
select network_economy.coin('e1000000-0000-4000-8000-000000000001',500,'test','e1000000-0000-4000-8000-000000000100','Test opening balance');
select throws_ok($$select public.network_purchase_v1((select id from public.shop_products where sku='QA-AVATAR'),
 'e1000000-0000-4000-8000-000000000020',1)$$,'P0001','Price changed. Refresh and confirm the new price.','Client cannot set price');
select lives_ok($$select public.network_purchase_v1((select id from public.shop_products where sku='QA-AVATAR'),
 'e1000000-0000-4000-8000-000000000020',500)$$,'Authoritative price purchases cosmetic');
select lives_ok($$select public.network_purchase_v1((select id from public.shop_products where sku='QA-AVATAR'),
 'e1000000-0000-4000-8000-000000000020',500)$$,'Retry returns original receipt');
select throws_ok($$select public.network_purchase_v1((select id from public.shop_products where sku='QA-AVATAR'),
 'e1000000-0000-4000-8000-000000000021',500)$$,'P0001','Item already owned','Another request cannot duplicate ownership');
select is((select balance from public.game_wallets where game_key is null),100::bigint,'Single purchase debit');
select is((select sum(delta)::bigint from public.wallet_ledger l join public.game_wallets w on w.id=l.wallet_id where w.game_key is null),100::bigint,'Coin ledger reconciles to wallet');
select lives_ok($$select public.network_equip_v1('killer-among-us','avatar',(select id from public.shop_products where sku='QA-AVATAR'))$$,
 'Owner can equip in compatible game');
select throws_ok($$select public.network_equip_v1('poker','avatar',(select id from public.shop_products where sku='QA-AVATAR'))$$,
 'P0001','Cosmetic unavailable for this slot','Owner cannot equip in incompatible game');
select ok((public.network_destination_entitlements_v1('killer-among-us','e1000000-0000-4000-8000-000000000001')->'items')
 @> '[{"key":"qa-avatar","equipped":true}]','Authorized destination resolves the same entitlement');

-- Adoption reuses an existing ownership row and leaves its original wallet and purchase untouched.
insert into public.shop_products(id,game_key,sku,name,currency_code,price,item_type,item_key)
 values('e1000000-0000-4000-8000-000000000050','shyst','LEGACY-TEST','Legacy cosmetic','TOKENS',10,'cosmetic','legacy-test');
insert into public.game_wallets(user_id,game_key,currency_code,balance)
 values('e1000000-0000-4000-8000-000000000001','shyst','TOKENS',37);
insert into public.player_inventory(user_id,game_key,product_id,item_key,item_type,quantity)
 values('e1000000-0000-4000-8000-000000000001','shyst','e1000000-0000-4000-8000-000000000050','legacy-test','cosmetic',2);
select pg_temp.as_member('e1000000-0000-4000-8000-000000000003');
select lives_ok($$select public.network_admin_save_v1('item','{
 "product_id":"e1000000-0000-4000-8000-000000000050","rarity":"rare","category":"banner",
 "acquisition":"market","games":["shyst","killer-among-us"],"published":false
}', 'Adopt existing cosmetic entitlement')$$,'Admin can adopt a mapped legacy cosmetic without a duplicate catalog identity');
select is((select quantity from public.player_inventory where product_id='e1000000-0000-4000-8000-000000000050'),2::bigint,
 'Adoption preserves existing inventory quantity');
select is((select balance from public.game_wallets where currency_code='TOKENS'),37::bigint,'Legacy wallet remains separate');
select lives_ok($$select public.network_admin_adjust_v1('e1000000-0000-4000-8000-000000000051',
 (select player_id from public.profiles where id='e1000000-0000-4000-8000-000000000001'),'reversal',null,
 (select id from public.wallet_ledger where source='purchase'),'Test purchase reversal')$$,'A reversal compensates the purchase entry');
select is((select balance from public.game_wallets where game_key is null),600::bigint,'Reversal retains a reconciled wallet balance');
select is((select count(*) from public.player_inventory v join public.shop_products p on v.product_id=p.id where p.sku='QA-AVATAR'),1::bigint,
 'A compensating reversal preserves ownership');
select ok(exists(select from public.audit_log where action='economy.reversal'),'Administrative reversal is audited');

select pg_temp.as_member('e1000000-0000-4000-8000-000000000001','unrelated-client');
select throws_ok($$select public.network_member_economy_v1()$$,'42501','Sign in with a NetwØrk account','Foreign JWT audience rejected');

select * from finish();
rollback;
