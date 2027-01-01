begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_temp;
select plan(9);

select ok(not has_function_privilege('anon','public.deoen_state_v1()','execute')
  and not has_function_privilege('authenticated','public.ingest_deoen_xp_v1(uuid,text,uuid,integer)','execute')
  and not has_function_privilege('authenticated','public.deoen_discovery_outbox_v1()','execute')
  and not has_function_privilege('authenticated','public.deoen_publish_discovery_v1(uuid)','execute')
  and not has_schema_privilege('authenticated','deoen_life','usage'),'Private RPCs, XP ingestion and outbox are isolated');

select is(deoen_life.cosmetic_tier('[{"rarity":"degen","units":2},{"rarity":"rare","units":20000}]',1)->>'rarity',
  'degen','Both exact one-billionth slots reach the rarest tier');
select is(deoen_life.cosmetic_tier('[{"rarity":"degen","units":2},{"rarity":"rare","units":20000}]',2)->>'rarity',
  'rare','Exclusive tier intervals do not overlap');
select is(deoen_life.cosmetic_tier('[{"rarity":"degen","units":2}]',2),null::jsonb,'A miss awards no cosmetic');

insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values
  ('1ded1000-0000-4000-8000-000000000001','{"provider":"discord"}','{"username":"life_alpha"}'),
  ('1ded1000-0000-4000-8000-000000000002','{"provider":"discord"}','{"username":"life_bravo"}');

create function pg_temp.assert(ok boolean, details text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%', details; end if;
end $$;
create function pg_temp.rejects(query text, expected text) returns void language plpgsql as $$
begin
  begin execute query;
  exception when others then
    perform pg_temp.assert(sqlerrm=expected, 'Expected '||expected||', got '||sqlerrm);
    return;
  end;
  raise exception 'Expected rejection: %', expected;
end $$;
create function pg_temp.claims(actor uuid) returns text language sql as $$
select set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aud','authenticated')::text,true)
$$;

do $$
declare
  alice uuid := '1ded1000-0000-4000-8000-000000000001';
  bob uuid := '1ded1000-0000-4000-8000-000000000002';
  part uuid; choices jsonb; state jsonb; trip uuid; report jsonb; feed uuid; discovery uuid;
begin
  update network_economy.settings set enabled=true;
  update network_economy.missions set state='draft' where category='daily';
  insert into network_economy.degen_loadouts(user_id,slot,name,items,active)
    select alice,1,'Original',jsonb_object_agg(definition->>'slot',id),true from network_economy.degen_parts
    where definition->>'kind'='primary' and definition->>'collection'='no-change';
  select product_id into part from network_economy.degen_parts where id='drop-head-tag-face';
  update network_economy.items set acquisition='earned', acquisition_class='adventure', published=true where product_id=part;
  update public.shop_products set stock_remaining=1 where id=part;
  insert into deoen_life.loot_pool select id,part from deoen_life.premises;
  perform network_economy.save_coin_version(alice,
    '{"version":1,"adventure_min":26,"adventure_max":26,"rare_units":1000000000,"legendary_units":0,"degen_units":0}',
    'Guaranteed test reward');
  update deoen_life.cosmetic_rates set qualifies_for_announcement=true where rarity='rare';


  perform set_config('request.jwt.claims',jsonb_build_object('sub',alice,'role','authenticated',
    'aud','authenticated','client_id','test-game-client')::text,true);
  set local role authenticated;
  perform pg_temp.rejects('select public.deoen_state_v1()', 'Sign in with a NetwØrk account');
  perform pg_temp.claims(alice);
  state := public.deoen_state_v1();
  perform pg_temp.assert(state #>> '{progress,level}'='1', 'Starts at level one');
  perform public.deoen_preferences_v1(false,true,true);
  choices := public.deoen_offers_v1();
  perform pg_temp.assert(jsonb_array_length(choices->'choices')=3 and choices=public.deoen_offers_v1(),
    'Three saved offers are reused across reads');
  perform pg_temp.rejects(format('select public.deoen_start_v1(%L,%L)',choices->>'offer_id','unauthorized'),
    'These choices expired. Reopen Bad DecisiØns.');
  state := public.deoen_start_v1((choices->>'offer_id')::uuid,choices #>> '{choices,0,id}');
  trip := (state #>> '{trip,id}')::uuid;
  perform pg_temp.assert(state #>> '{trip,phase}'='away', 'Starts away');
  perform pg_temp.rejects(format('select public.deoen_start_v1(%L,%L)',choices->>'offer_id',choices #>> '{choices,1,id}'),
    'Your DeØen already has a trip');
  perform pg_temp.rejects(format('select public.deoen_claim_v1(%L)',trip),'Your DeØen is still out');

  perform pg_temp.claims(bob);
  perform pg_temp.rejects(format('select public.deoen_claim_v1(%L)',trip),'This trip is unavailable');
  reset role;
  update deoen_life.adventures set started_at=now()-interval '1 hour',ready_at=now()-interval '1 minute' where id=trip;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',alice,'role','authenticated',
    'aud','authenticated','client_id','test-game-client')::text,true);
  set local role authenticated;
  perform pg_temp.rejects('select public.deoen_state_v1()', 'Sign in with a NetwØrk account');
  perform pg_temp.claims(alice);
  state := public.deoen_state_v1();
  perform pg_temp.assert(state #>> '{trip,phase}'='returned' and state->>'roaming'='false', 'The DB clock controls return and idle persists');
  report := public.deoen_claim_v1(trip);
  perform pg_temp.assert(report=public.deoen_claim_v1(trip), 'Duplicate claim returns the same finalized story');
  perform pg_temp.assert(report=public.deoen_journal_v1() #> '{entries,0}', 'Journal preserves the finalized report');
  perform pg_temp.assert(report->>'coin'='26' and report->>'product_id'=part::text, 'Configured rewards settle');
  perform pg_temp.assert(public.deoen_state_v1() #>> '{progress,lifetime_xp}'=report->>'xp', 'DeØen XP matches guaranteed reward');
  feed := public.deoen_share_v1(trip,'friends');
  perform pg_temp.assert(feed=public.deoen_share_v1(trip,'friends'), 'Confirmed sharing is idempotent');
  reset role;

  perform pg_temp.assert((select balance from public.game_wallets where user_id=alice and game_key is null)=26
    and (select count(*) from public.wallet_ledger where reference_id=trip and source='deoen-adventure')=1, 'One central wallet credit');
  perform pg_temp.assert((select count(*) from deoen_life.xp_events where reference=trip)=1
    and not exists(select from network_economy.xp where user_id=alice), 'No duplicate or account XP');
  perform pg_temp.assert((select quantity from public.player_inventory where user_id=alice and product_id=part)=1
    and (select stock_remaining from public.shop_products where id=part)=0, 'Exactly one centrally owned, stock-limited cosmetic');
  discovery := (report->>'discovery_id')::uuid;
  perform pg_temp.assert(exists(select from deoen_life.discoveries where id=discovery and discoverer=alice and adventure_id=trip)
    and public.deoen_discovery_outbox_v1() #>> '{0,id}'=discovery::text,'Discovery origin and opt-in event are persisted');
  perform pg_temp.assert(public.deoen_publish_discovery_v1(discovery) is null,'Public announcements are disabled by default');
  update deoen_life.announcements set enabled=true;
  perform public.deoen_preferences_v1(p_discovery_announcements=>false);
  perform pg_temp.assert(public.deoen_discovery_outbox_v1()='[]'::jsonb,'Outbox respects a changed preference');
  perform pg_temp.assert(public.deoen_publish_discovery_v1(discovery) is null,'Publication checks the current preference');
  perform public.deoen_preferences_v1(p_discovery_announcements=>true);
  perform pg_temp.assert(public.deoen_publish_discovery_v1(discovery)=discovery
    and public.deoen_publish_discovery_v1(discovery)=discovery,'Central announcement publication is idempotent');
  perform pg_temp.assert((select count(*) from public.network_announcements where id=discovery)=1,
    'One anonymous public announcement was published');
  perform pg_temp.assert((select audience from network_feed.entries where id=feed)='friends','AfterhØurs keeps the selected audience');
end $$;
select pass('Adventure lifecycle, ownership, exactly-once settlement, provenance, and journal');

do $$
declare
  alice uuid := '1ded1000-0000-4000-8000-000000000001';
  bob uuid := '1ded1000-0000-4000-8000-000000000002';
  bob_id text; alice_id text; message uuid; request uuid := gen_random_uuid();
begin
  select player_id into bob_id from public.profiles where id=bob;
  select player_id into alice_id from public.profiles where id=alice;
  perform pg_temp.claims(alice);
  set local role authenticated;
  perform pg_temp.rejects(format('select public.deoen_send_v1(%L,%L,%L)',bob_id,'Hi',request),
    'Messaging is unavailable for this player');
  reset role;
  insert into public.friendships(requester,addressee,status) values(alice,bob,'accepted');
  set local role authenticated;
  message := public.deoen_send_v1(bob_id,'  You dropped a clipboard.  ',request);
  perform pg_temp.assert(message=public.deoen_send_v1(bob_id,'  You dropped a clipboard.  ',request),'No duplicate D2D delivery');
  for n in 1..4 loop
    perform public.deoen_send_v1(bob_id,'Sup '||n,gen_random_uuid());
  end loop;
  perform pg_temp.rejects(format('select public.deoen_send_v1(%L,%L,gen_random_uuid())',bob_id,'One too many'),
    'Give your DeØen a break before sending another message');
  perform pg_temp.rejects(format('select public.deoen_read_message_v1(%L)',message),'This message is unavailable');
  perform pg_temp.claims(bob);
  perform pg_temp.assert((public.deoen_state_v1()->>'unread')::boolean,'Offline deliveries surface when signed in');
  perform public.deoen_preferences_v1(p_d2d_notifications=>false);
  perform pg_temp.assert(not (public.deoen_state_v1()->>'unread')::boolean
    and jsonb_array_length(public.deoen_d2d_v1()->'inbox')=5,'Notification preference suppresses badge without deleting inbox');
  perform pg_temp.assert(exists(select from jsonb_array_elements(public.deoen_d2d_v1()->'inbox') m
    where m->>'id'=message::text and m->>'body'='  You dropped a clipboard.  '),'Message remains verbatim');
  perform public.deoen_read_message_v1(message);
  perform public.deoen_send_v1(alice_id,'Thanks for finding it.',gen_random_uuid(),message);
  perform public.deoen_report_message_v1(message,'harassment');
  perform public.block_player(alice_id);
  perform pg_temp.assert(public.deoen_d2d_v1()->'inbox'='[]'::jsonb,'Blocking prevents inbox exposure');
  perform pg_temp.claims(alice);
  perform pg_temp.rejects(format('select public.deoen_send_v1(%L,%L,gen_random_uuid())',bob_id,'Hi'),
    'Messaging is unavailable for this player');
  reset role;
  perform pg_temp.assert(exists(select from public.player_reports where reporter_id=bob and target_id=alice
    and details like '%'||message||'%'),'Verbatim report reaches existing moderation');
end $$;
select pass('D2D authorization, blocking, reporting, rate limits, reply, delivery, and preferences');

do $$
declare
  alice uuid := '1ded1000-0000-4000-8000-000000000001';
  trip deoen_life.adventures; premise deoen_life.premises; generated jsonb;
  signatures text[] := '{}'; first_sample jsonb;
begin
  trip.user_id := alice;
  for premise in select * from deoen_life.premises loop
    trip.premise_id := premise.id;
    trip.configuration := to_jsonb(premise);
    for n in 1..32 loop
      trip.seed := md5(premise.id||n)::uuid;
      generated := deoen_life.story(trip,0,null);
      if n=1 then
        first_sample := deoen_life.story(trip,0,null);
        perform pg_temp.assert(first_sample=generated,'Story is deterministic from the same fictional context');
      end if;
      perform pg_temp.assert(generated->>'contact'<>generated->>'accomplice'
        and exists(select from deoen_life.locations l where id=generated->>'location' and premise.tag=any(l.tags))
        and (select count(*) from deoen_life.characters c where id in (generated->>'contact',generated->>'accomplice')
          and premise.tag=any(c.tags) and (cardinality(c.locations)=0 or generated->>'location'=any(c.locations)))=2,
        'Each story uses compatible locations and two distinct compatible characters');
      perform pg_temp.assert(not (generated->>'paragraphs' like '%life_alpha%'), 'Account data stays out of stories');
      perform pg_temp.assert(not exists(select from deoen_life.adventures a
        where a.user_id=alice and a.signature=generated->>'signature'),'Recent exact signatures are rejected');
      signatures := array_append(signatures,generated->>'signature');
    end loop;
  end loop;
  perform pg_temp.assert((select count(distinct s) from unnest(signatures) s)>=280,'Seeded sample has high narrative diversity');
end $$;
select pass('Seeded reports obey compatibility, variation, and repetition constraints');

select ok((
  select sum(casting.count * beats.encounters * beats.complications * beats.twists *
    beats.excuses * beats.outcomes * beats.aftermaths)
  from deoen_life.premises p
  cross join lateral (
    select count(*) from deoen_life.locations l
    join deoen_life.characters c on p.tag=any(c.tags) and (cardinality(c.locations)=0 or l.id=any(c.locations))
    join deoen_life.characters a on p.tag=any(a.tags) and (cardinality(a.locations)=0 or l.id=any(a.locations))
    where p.tag=any(l.tags) and c.id<>a.id
  ) casting
  cross join lateral (
    select count(*) filter(where kind='encounter') encounters, count(*) filter(where kind='complication') complications,
      count(*) filter(where kind='twist') twists, count(*) filter(where kind='excuse') excuses,
      count(*) filter(where kind='outcome') outcomes, count(*) filter(where kind='aftermath') aftermaths
    from deoen_life.beats b
    where (cardinality(b.tags)=0 or p.tag=any(b.tags)) and (b.voice is null or b.voice='deadpan') and
      (b.rarity is null or b.rarity=p.rarity)
  ) beats
)>100000,'The initial library supports over 100,000 compatible beat and cast combinations');

do $$
declare actor uuid := '1ded1000-0000-4000-8000-000000000002'; event_id uuid:=gen_random_uuid();
begin
  insert into deoen_life.xp_sources values ('validated-test',100,true);
  set local role service_role;
  perform pg_temp.assert(public.ingest_deoen_xp_v1(actor,'validated-test',event_id,80),'Trusted source can award XP');
  perform pg_temp.assert(not public.ingest_deoen_xp_v1(actor,'validated-test',event_id,80),'Trusted event retries are idempotent');
  perform pg_temp.rejects(format('select public.ingest_deoen_xp_v1(%L,%L,%L,1000)',actor,'validated-test',gen_random_uuid()),
    'Invalid companion XP event');
  perform pg_temp.rejects(format('select public.ingest_deoen_xp_v1(%L,%L,%L,80)',actor,'adventure',gen_random_uuid()),
    'XP source is unavailable');
  reset role;
  perform pg_temp.assert(deoen_life.progress(actor)->>'level'='2'
    and (select count(*) from deoen_life.unlocks where user_id=actor)=3,'Threshold grants personality and animation unlocks');
end $$;
select pass('Validated service events enforce caps, replay protection, and level unlocks');


select * from finish();
rollback;
