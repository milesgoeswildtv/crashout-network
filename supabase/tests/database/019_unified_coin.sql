begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_temp;
select plan(13);

select ok(not has_function_privilege('authenticated','public.network_folded_command_v1(jsonb)','execute') and
 not has_function_privilege('anon','public.network_folded_expire_v1(uuid)','execute'),
 'Only the service adapter can issue table commands');
select is((select array_agg(amount order by place) from network_economy.folded_payouts(400)),
 array[250,100,50]::bigint[],'Ð Tier pays the exact full-table benchmark');
select is((select array_agg(amount order by place) from network_economy.folded_payouts(2000)),
 array[1250,500,250]::bigint[],'A Tier pays the exact full-table benchmark');
select is((select array_agg(amount order by place) from network_economy.folded_payouts(12000)),
 array[7500,3000,1500]::bigint[],'Ø Tier pays the exact full-table benchmark');
select is((select array_agg(amount order by place) from network_economy.folded_payouts(250)),
 array[156,63,31]::bigint[],'A short table pays every whole CØIN');
select is((select count(*) from generate_series(1,1000) pot
 where (select sum(amount) from network_economy.folded_payouts(pot))<>pot),0::bigint,
 'Rounding conserves the pot across 1,000 inputs');

insert into auth.users(id,raw_app_meta_data,raw_user_meta_data)
values('c0100000-0000-4000-8000-000000000001','{"provider":"discord"}','{"username":"unified_wallet_qa"}');
update network_economy.settings set enabled=true;
update network_economy.sources set enabled=true where destination='killer-among-us';
update network_economy.event_types set verified=true where code='killer-among-us.match_completed';
create function pg_temp.assert(ok boolean,p_message text) returns void language plpgsql as $$
begin
 if ok is distinct from true then raise exception '%',p_message; end if;
end $$;

do $$
declare actor uuid:='c0100000-0000-4000-8000-000000000001'; origin timestamptz:=clock_timestamp();
begin
 perform network_economy.reconcile_standard(actor,origin);
 perform pg_temp.assert((select count(*) from network_economy.assignments where user_id=actor and queue_slot<=3)=3,
 'Three initial active slots');
 perform pg_temp.assert((select count(*) from network_economy.assignments where user_id=actor and queue_slot>3)=0,
 'No initial reserve');
 perform network_economy.reconcile_standard(actor,origin+interval '8h');
 perform pg_temp.assert((select count(*) from network_economy.assignments where user_id=actor and queue_slot>3)=1,'Eight hours');
 perform network_economy.reconcile_standard(actor,origin+interval '16h');
 perform pg_temp.assert((select count(*) from network_economy.assignments where user_id=actor and queue_slot>3)=2,'Sixteen hours');
 perform network_economy.reconcile_standard(actor,origin+interval '24h');
 perform pg_temp.assert((select count(*) from network_economy.assignments where user_id=actor and queue_slot>3)=3,'Twenty-four hours');
 perform network_economy.reconcile_standard(actor,origin+interval '72h');
 perform pg_temp.assert((select count(*) from network_economy.assignments where user_id=actor and queue_slot is not null)=6,
 'Cap remains six');
 perform pg_temp.assert((select next_at>origin+interval '72h' and next_at<=origin+interval '80h'
  from network_economy.mission_clocks where user_id=actor),'Full queue consumed all elapsed ticks');
end $$;
select pass('Three slots fill at eight-hour intervals and cap at six with no overflow');

-- Give a single active assignment one trusted event to finish. Leave the reserve
-- pointed at the same event to verify that promotion cannot count that event twice.
-- Keep the randomly selected companion and generic match objectives outside
-- this fixture so only slot 1 can complete from the delivered match.
update network_economy.assignments
 set snapshot=snapshot||'{"event_code":"network.adventure_completed","alternate_event":null,"conditions":{}}'
 where queue_slot is not null;
update network_economy.assignments set activated_at=now()-interval '1 minute',assigned_at=now()-interval '1 minute',
 snapshot=snapshot||'{"event_code":"killer-among-us.match_completed","target":1,"coin":50,"conditions":{}}'
 where queue_slot=1;
update network_economy.assignments set snapshot=snapshot||'{"event_code":"killer-among-us.match_completed","target":1,"conditions":{}}'
 where queue_slot=4;
select is(public.network_receive_event_v1('killer-among-us','coin-qa-1',1,'killer-among-us.match_completed','coin-qa-match',
 'c0100000-0000-4000-8000-000000000001',now(),null,'{}'),'accepted','Valid game event is accepted');
select ok((select count(*) from network_economy.assignments where queue_slot<=3)=3 and
  (select count(*) from network_economy.assignments where queue_slot>3)=2 and
  (select count from network_economy.assignments where queue_slot=1)=0 and
  (select count(*) from public.wallet_ledger where source='mission' and delta=50)>=1 and
  not exists(select from network_economy.assignments where queue_slot is not null and expires_at is not null),
 'Trusted completion credits CØIN and promotes a reserve without advancing it or expiring slots');
select is(public.network_receive_event_v1('killer-among-us','coin-qa-1',1,'killer-among-us.match_completed','coin-qa-match',
 'c0100000-0000-4000-8000-000000000001',now(),null,'{}'),'duplicate','Verified event replay is deduplicated');

update public.user_roles set role='superadmin' where user_id='c0100000-0000-4000-8000-000000000001';
select set_config('request.jwt.claims','{"role":"authenticated","aud":"authenticated","sub":"c0100000-0000-4000-8000-000000000001"}',true);
select lives_ok($$select public.network_admin_save_v1('coin_version','{"version":1,"mission_coin":55}',
 'Balance test configuration')$$,'Authorized administrator can save a new configuration');
select ok((network_economy.coin_config()).mission_coin=55 and
  (select count(*) from network_economy.coin_versions)=2 and
  exists(select from public.audit_log where action='economy.config_saved' and target_type='coin_version'),
 'New settings are active and prior settings and change reason remain auditable');
select throws_ok($$select public.network_admin_save_v1('coin_version','{"version":1,"mission_coin":10}',
 'Stale balance test')$$,'P0001','Configuration changed. Reload before saving.','Stale version cannot overwrite recent balancing');

select * from finish();
rollback;
