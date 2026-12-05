-- Freeze legacy spend and publishing while preserving their original receipts and provenance.
revoke execute on function public.purchase_shop_product(uuid,integer) from public,anon,authenticated;
revoke execute on function public.admin_save_shop_product(uuid,public.game_key,text,text,text,text,bigint,text,text,jsonb,bigint,integer,boolean)
  from public,anon,authenticated;
revoke insert,update,delete,truncate on public.game_wallets,public.wallet_ledger,public.shop_products,
  public.player_inventory,public.shop_purchases from public,anon,authenticated,service_role;

create table economy.legacy_wallet_transfers (
  wallet uuid primary key references public.game_wallets(id),
  actor uuid not null references public.profiles(id),
  original_balance bigint not null,
  original_ledger_total numeric not null,
  numerator integer not null check(numerator>0),
  denominator integer not null check(denominator>0),
  credited bigint not null check(credited>=0),
  transaction_id uuid unique references economy.ledger(id),
  reason text not null,
  at timestamptz not null default now()
);

insert into economy.experiences(key,name,status)
  select 'legacy-'||key::text,display_name,'retired' from public.games on conflict do nothing;
insert into economy.experience_categories(experience,category)
  select key,'legacy' from economy.experiences where key like 'legacy-%' on conflict do nothing;

create function economy.import_inventory(player uuid) returns void
language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.player_inventory where user_id=player) then return; end if;
  perform economy.lock_account(player);
  insert into economy.items(key,name,description,category,state,acquisition,released_at)
    select 'legacy-'||p.id,p.name,p.description,'legacy','retired','legacy',p.created_at
    from public.shop_products p join public.player_inventory i on i.product_id=p.id where i.user_id=player
    on conflict do nothing;
  insert into economy.compatibility(item,experience,category)
    select 'legacy-'||i.product_id,'legacy-'||i.game_key::text,'legacy'
    from public.player_inventory i where i.user_id=player on conflict do nothing;
  insert into economy.entitlement_grants(user_id,item,kind,reference,quantity,at,metadata)
    select i.user_id,'legacy-'||i.product_id,'migration','legacy-inventory:'||i.id,
      i.quantity,i.acquired_at,i.item_metadata
    from public.player_inventory i where i.user_id=player on conflict do nothing;
end;
$$;
do $$
declare player uuid;
begin
  for player in select distinct user_id from public.player_inventory order by user_id
  loop perform economy.import_inventory(player); end loop;
end;
$$;

create or replace function public.economy_account_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
declare player uuid:=economy.member(auth.uid());
begin
  if not exists(select 1 from economy.accounts where user_id=player and initialized) and
    exists(select 1 from economy.settings where enabled) then perform economy.initialize(player); end if;
  return economy.account_payload(player) || jsonb_build_object(
    'receipts',coalesce((select jsonb_agg((to_jsonb(p)-'user_id'-'request_id'-'price') ||
      jsonb_build_object('price',p.price::text) order by p.at desc,p.id)
      from (select * from economy.purchases where user_id=player order by at desc,id limit 30) p),'[]'::jsonb),
    'legacy_wallets',coalesce((select jsonb_agg(jsonb_build_object(
      'game',w.game_key,'currency',w.currency_code,'balance',w.balance::text,
      'migrated',m.wallet is not null,'credited',m.credited::text))
      from public.game_wallets w left join economy.legacy_wallet_transfers m on m.wallet=w.id
      where w.user_id=player),'[]'::jsonb),
    'legacy_receipts',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'game',p.game_key,'name',s.name,
      'currency',p.currency_code,'total',p.total_price::text,'at',p.created_at) order by p.created_at desc,p.id)
      from (select * from public.shop_purchases where user_id=player order by created_at desc,id limit 30) p
      join public.shop_products s on s.id=p.product_id),'[]'::jsonb)
  );
end;
$$;

create function economy.reconcile_wallet(actor uuid,wallet_id uuid,expected bigint,numerator integer,denominator integer,reason text)
returns jsonb language plpgsql set search_path='' as $$
declare
  w public.game_wallets;
  prior economy.legacy_wallet_transfers;
  existing_total numeric;
  scaled numeric;
  credited bigint;
  receipt economy.ledger;
begin
  if numerator is null or denominator is null or numerator<1 or denominator<1 or expected is null or
      coalesce(length(trim(reason)),0) not between 8 and 300 then raise exception 'Conversion approval and exact balance required'; end if;
  select * into strict w from public.game_wallets where id=wallet_id for share;
  perform economy.lock_account(w.user_id);
  select * into prior from economy.legacy_wallet_transfers where wallet=wallet_id;
  if found then
    if (prior.original_balance,prior.numerator,prior.denominator) is distinct from (expected,numerator,denominator) then
      raise exception 'Wallet was already reconciled under another conversion';
    end if;
    return to_jsonb(prior);
  end if;
  if w.balance<>expected then raise exception 'Legacy balance changed'; end if;
  select coalesce(sum(delta),0) into existing_total from public.wallet_ledger l where l.wallet_id=w.id;
  scaled:=w.balance::numeric*numerator;
  if mod(scaled,denominator)<>0 or scaled/denominator>9007199254740991 then
    raise exception 'Conversion must preserve whole units within the balance limit';
  end if;
  credited:=(scaled/denominator)::bigint;
  if credited>0 then receipt:=economy.post(w.user_id,credited,'migration',w.game_key::text,'legacy-wallet:'||w.id); end if;
  insert into economy.legacy_wallet_transfers values(w.id,actor,w.balance,existing_total,
    numerator,denominator,credited,receipt.id,reason,now()) returning * into prior;
  return to_jsonb(prior);
end;
$$;

create function economy.admin_listing(payload jsonb) returns uuid
language plpgsql set search_path='' as $$
declare listing_id uuid:=coalesce((payload->>'id')::uuid,gen_random_uuid()); item_keys text[];
begin
  select array_agg(distinct value) into item_keys from jsonb_array_elements_text(payload->'items') as keys(value);
  if coalesce(cardinality(item_keys),0) not between 1 and 30 then raise exception 'Choose 1 to 30 distinct items'; end if;
  if payload->>'state'='published' and exists(select 1 from unnest(item_keys) as x(key)
      left join economy.items i on i.key=x.key where i.key is null or i.state<>'released'
        or i.acquisition not in ('store','multiple')) then
    raise exception 'Published listings require released items eligible for store acquisition';
  end if;
  insert into economy.listings as l(id,name,description,image_url,price,featured,state,starts_at,ends_at,stock,minimum_account_days)
    values(listing_id,payload->>'name',coalesce(payload->>'description',''),nullif(payload->>'image_url',''),
      (payload->>'price')::bigint,coalesce((payload->>'featured')::boolean,false),coalesce(payload->>'state','draft'),
      coalesce((payload->>'starts_at')::timestamptz,now()),(payload->>'ends_at')::timestamptz,
      (payload->>'stock')::bigint,coalesce((payload->>'minimum_account_days')::integer,0))
    on conflict(id) do update set name=excluded.name,description=excluded.description,image_url=excluded.image_url,
      price=excluded.price,featured=excluded.featured,state=excluded.state,starts_at=excluded.starts_at,
      ends_at=excluded.ends_at,stock=excluded.stock,minimum_account_days=excluded.minimum_account_days,version=l.version+1
    where l.version=(payload->>'version')::integer;
  if not found then raise exception 'Listing changed. Reload its latest version'; end if;
  delete from economy.listing_items where listing=listing_id;
  insert into economy.listing_items(listing,item) select listing_id,unnest(item_keys);
  return listing_id;
end;
$$;

create function economy.admin_mission(payload jsonb) returns uuid
language plpgsql set search_path='' as $$
declare
  mission_id uuid:=coalesce((payload->>'id')::uuid,gen_random_uuid());
  previous economy.missions;
  state text:=coalesce(payload->>'state','draft');
  mission_key text:=payload->>'key';
  obj jsonb;
  context_filter jsonb;
  item_keys text[];
  prerequisites text[];
  next_version integer;
begin
  -- One editor per mission key also serializes cycle checks across unrelated drafts.
  perform pg_advisory_xact_lock(hashtextextended('economy-mission-definitions',0));
  select * into previous from economy.missions where id=mission_id for update;
  if found and previous.state<>'draft' then
    if state<>'retired' then raise exception 'Publish a new version to change a published mission'; end if;
    update economy.missions set state='retired' where id=mission_id;
    return mission_id;
  end if;
  if previous.key is not null and previous.key<>mission_key then raise exception 'Mission identifiers cannot change'; end if;
  if coalesce(jsonb_typeof(payload->'objectives'),'null')<>'array' or
    jsonb_array_length(payload->'objectives') not between 1 and 24 then raise exception 'Choose 1 to 24 objectives'; end if;
  select array_agg(distinct value) into item_keys from jsonb_array_elements_text(coalesce(payload->'items','[]')) x(value);
  select array_agg(distinct value) into prerequisites from jsonb_array_elements_text(coalesce(payload->'prerequisites','[]')) x(value);
  if coalesce(cardinality(item_keys),0)>30 or coalesce(cardinality(prerequisites),0)>12 then raise exception 'Mission configuration limit exceeded'; end if;
  if exists(with recursive chain(key) as (
    select unnest(prerequisites) union
    select pre.required_key from chain c join economy.missions old on old.key=c.key
      join economy.mission_prerequisites pre on pre.mission=old.id where old.state<>'retired'
  ) select 1 from chain where key=mission_key) then raise exception 'Cyclic mission prerequisite'; end if;
  select coalesce(previous.version,coalesce(max(version),0)+1) into next_version from economy.missions where key=mission_key;
  if state='published' then
    if exists(select 1 from economy.missions where key=mission_key and id<>mission_id and state='published') then
      raise exception 'Retire the currently published version before publishing';
    end if;
    if exists(select 1 from unnest(item_keys) x(key) left join economy.items i on i.key=x.key
      where i.key is null or i.state<>'released' or i.acquisition not in ('mission','multiple')) then
      raise exception 'Mission rewards require released items eligible for mission acquisition';
    end if;
    if exists(select 1 from unnest(prerequisites) p(key) where not exists(
      select 1 from economy.missions prior where prior.key=p.key and prior.state<>'draft')) then
      raise exception 'Mission prerequisite is unavailable';
    end if;
    if coalesce((payload->>'currency')::bigint,0)>0 and not exists(select 1 from economy.settings
      where daily_reward_cap >= (payload->>'currency')::bigint) then
      raise exception 'Configure an approved daily earning cap before publishing this reward';
    end if;
  end if;
  insert into economy.missions(id,key,version,title,description,track,recurrence,experience,state,starts_at,ends_at,
    hidden,sequential,auto_claim,minimum_account_days,currency)
    values(mission_id,mission_key,next_version,payload->>'title',coalesce(payload->>'description',''),payload->>'track',
      coalesce(payload->>'recurrence','once'),nullif(payload->>'experience',''),state,
      coalesce((payload->>'starts_at')::timestamptz,now()),(payload->>'ends_at')::timestamptz,
      coalesce((payload->>'hidden')::boolean,false) or payload->>'track'='hidden',
      coalesce((payload->>'sequential')::boolean,false) or payload->>'track'='chain',
      coalesce((payload->>'auto_claim')::boolean,false),coalesce((payload->>'minimum_account_days')::integer,0),
      coalesce((payload->>'currency')::bigint,0))
    on conflict(id) do update set title=excluded.title,description=excluded.description,track=excluded.track,
      recurrence=excluded.recurrence,experience=excluded.experience,state=excluded.state,starts_at=excluded.starts_at,
      ends_at=excluded.ends_at,hidden=excluded.hidden,sequential=excluded.sequential,
      auto_claim=excluded.auto_claim,minimum_account_days=excluded.minimum_account_days,currency=excluded.currency;
  delete from economy.objectives where mission=mission_id;
  delete from economy.mission_prerequisites where mission=mission_id;
  delete from economy.mission_items where mission=mission_id;
  for obj in select value from jsonb_array_elements(payload->'objectives') loop
    context_filter:=coalesce(obj->'context_filter','{}'::jsonb);
    if jsonb_typeof(context_filter)<>'object' or octet_length(context_filter::text)>512 then
      raise exception 'Invalid objective context filter';
    end if;
    if exists(select 1 from jsonb_each(context_filter) e where e.key not in ('match_id','outcome','mode','event_id')
      or jsonb_typeof(e.value)<>'string' or e.value#>>'{}' !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$') then
      raise exception 'Invalid objective context filter';
    end if;
    if state='published' and not exists(select 1 from economy.event_types t where t.code=obj->>'code'
      and (coalesce(obj->>'experience',payload->>'experience') is null or
        t.experience=coalesce(obj->>'experience',payload->>'experience')) and t.enabled
        and (obj->>'outcome' is null or 'outcome'=any(t.context_keys))
        and not exists(select 1 from jsonb_object_keys(context_filter) as f(key) where not f.key=any(t.context_keys))
        and (obj->>'distinct_by' is distinct from 'match' or 'match_id'=any(t.context_keys))
        and (obj->>'distinct_by' is distinct from 'event_id' or 'event_id'=any(t.context_keys))) then
      raise exception 'Published objective requires an enabled compatible event type';
    end if;
    insert into economy.objectives(mission,step,label,code,experience,outcome,distinct_by,target,context_filter)
      values(mission_id,(obj->>'step')::integer,obj->>'label',obj->>'code',
        nullif(obj->>'experience',''),nullif(obj->>'outcome',''),coalesce(obj->>'distinct_by','event'),
        (obj->>'target')::integer,context_filter);
  end loop;
  insert into economy.mission_prerequisites select mission_id,unnest(prerequisites);
  insert into economy.mission_items select mission_id,unnest(item_keys);
  return mission_id;
end;
$$;

create function economy.admin_refund(purchase_id uuid,reason text) returns jsonb
language plpgsql set search_path='' as $$
declare p economy.purchases;
begin
  if coalesce(length(trim(reason)),0) not between 8 and 300 then raise exception 'An audit reason is required'; end if;
  select * into strict p from economy.purchases where id=purchase_id;
  perform economy.lock_account(p.user_id);
  select * into strict p from economy.purchases where id=purchase_id for update;
  if p.refunded_at is not null then return jsonb_build_object('id',p.id,'replayed',true); end if;
  perform economy.post(p.user_id,p.price,'refund',p.listing::text,'refund:'||p.id);
  update economy.entitlement_grants set revoked_at=now()
    where user_id=p.user_id and reference='purchase:'||p.id and revoked_at is null;
  delete from economy.loadouts l where l.user_id=p.user_id and l.item=any(p.items)
    and not exists(select 1 from economy.owned o where (o.user_id,o.item)=(l.user_id,l.item));
  update economy.purchases set refunded_at=now() where id=p.id;
  return jsonb_build_object('id',p.id,'replayed',false);
end;
$$;

create function public.economy_admin_write_v1(p_operation text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=economy.staff(auth.uid());
  result jsonb;
  player uuid;
  amount bigint;
  entry economy.ledger;
  id_ref text;
  keys text[];
begin
  if coalesce(jsonb_typeof(p_data),'null')<>'object' or octet_length(p_data::text)>32768 then
    raise exception 'Invalid economy configuration';
  end if;
  if not economy.limit_request(actor::text,'administration',60) then
    return jsonb_build_object('ok',false,'error','rate_limited');
  end if;
  id_ref:=coalesce(p_data->>'key',p_data->>'id',p_data->>'player',p_operation);
  case p_operation
    when 'settings' then
      update economy.settings set currency_name=nullif(p_data->>'name',''),currency_symbol=nullif(p_data->>'symbol',''),
        enabled=coalesce((p_data->>'enabled')::boolean,false),initial_distribution=coalesce((p_data->>'initial')::bigint,0),
        daily_reward_cap=(p_data->>'daily_cap')::bigint;
    when 'experience' then
      if p_data->>'key'='network' and p_data->>'status'<>'ready' then raise exception 'Network is the authoritative experience'; end if;
      insert into economy.experiences values(p_data->>'key',p_data->>'name',nullif(p_data->>'branding_url',''),
        nullif(p_data->>'destination_slug',''),coalesce(p_data->>'status','setup'),coalesce((p_data->>'missions')::boolean,false))
      on conflict(key) do update set name=excluded.name,branding_url=excluded.branding_url,
        destination_slug=excluded.destination_slug,status=excluded.status,missions=excluded.missions;
    when 'category' then
      insert into economy.categories values(p_data->>'key',p_data->>'label')
        on conflict(key) do update set label=excluded.label;
      if nullif(p_data->>'experience','') is not null then
        insert into economy.experience_categories values(p_data->>'experience',p_data->>'key') on conflict do nothing;
      end if;
    when 'slot' then
      insert into economy.slots values(p_data->>'experience',p_data->>'key',p_data->>'label',p_data->>'category')
        on conflict(experience,key) do update set label=excluded.label,category=excluded.category;
    when 'item' then
      insert into economy.items as i(key,name,description,category,image_url,rarity,state,acquisition,released_at)
      values(p_data->>'key',p_data->>'name',coalesce(p_data->>'description',''),p_data->>'category',nullif(p_data->>'image_url',''),
        nullif(p_data->>'rarity',''),coalesce(p_data->>'state','draft'),p_data->>'acquisition',
        coalesce((p_data->>'released_at')::timestamptz,now()))
      on conflict(key) do update set name=excluded.name,description=excluded.description,category=excluded.category,
        image_url=excluded.image_url,rarity=excluded.rarity,state=excluded.state,acquisition=excluded.acquisition,
        released_at=excluded.released_at,version=i.version+1
      where i.version=(p_data->>'version')::integer;
      if not found then raise exception 'Item changed. Reload its latest version'; end if;
    when 'compatibility' then
      insert into economy.compatibility(item,experience,category,slot,asset_key,asset_version,active,access_rule)
        select i.key,p_data->>'experience',i.category,nullif(p_data->>'slot',''),nullif(p_data->>'asset_key',''),
          (p_data->>'asset_version')::integer,coalesce((p_data->>'active')::boolean,false),coalesce(p_data->>'access_rule','cosmetic')
        from economy.items i where i.key=p_data->>'item'
      on conflict(item,experience) do update set slot=excluded.slot,asset_key=excluded.asset_key,
        asset_version=excluded.asset_version,active=excluded.active,access_rule=excluded.access_rule;
      if not found then raise exception 'Unknown item'; end if;
    when 'listing' then
      id_ref:=economy.admin_listing(p_data)::text;
    when 'event_type' then
      select array_agg(value) into keys from jsonb_array_elements_text(coalesce(p_data->'context_keys','[]')) x(value);
      amount:=coalesce((p_data->>'earning')::bigint,0);
      if amount>0 and not exists(select 1 from economy.settings where daily_reward_cap>=amount) then
        raise exception 'Configure an approved daily earning cap first';
      end if;
      if p_data->>'experience'='network' and p_data->>'code'<>'event_rsvp' then
        raise exception 'The Network has no authoritative producer for this event';
      end if;
      insert into economy.event_types values(p_data->>'experience',p_data->>'code',p_data->>'label',
        coalesce((p_data->>'enabled')::boolean,false),coalesce(keys,'{}'),amount)
      on conflict(experience,code) do update set label=excluded.label,enabled=excluded.enabled,
        context_keys=excluded.context_keys,earning=excluded.earning;
    when 'mission' then
      id_ref:=economy.admin_mission(p_data)::text;
    when 'refund' then
      result:=economy.admin_refund((p_data->>'id')::uuid,p_data->>'reason');
    when 'grant','promotion','reversal','entitlement','migration' then
      if coalesce(length(trim(p_data->>'reason')),0) not between 8 and 300 then raise exception 'An audit reason is required'; end if;
      if p_operation='migration' then
        result:=economy.reconcile_wallet((actor),(p_data->>'id')::uuid,(p_data->>'expected')::bigint,
          (p_data->>'numerator')::integer,(p_data->>'denominator')::integer,p_data->>'reason');
      elsif p_operation='reversal' then
        select * into strict entry from economy.ledger where id=(p_data->>'id')::uuid and kind in ('grant','promotion') and delta>0;
        entry:=economy.post(entry.user_id,-entry.delta,'reversal',entry.id::text,'reversal:'||entry.id);
        result:=to_jsonb(entry)-'balance_after'-'delta';
      else
        player:=(p_data->>'player')::uuid;
        if player is null or (p_data->>'request')::uuid is null then raise exception 'Account and request identifiers are required'; end if;
        perform economy.lock_account(player);
        if p_operation='entitlement' then
          if not exists(select 1 from economy.items where key=p_data->>'item'
             and state='released' and acquisition in ('admin','promotion','achievement','event','multiple')) then
            raise exception 'Item is not eligible for an administrative grant';
          end if;
          if exists(select 1 from economy.entitlement_grants where user_id=player
             and reference='admin-item:'||(p_data->>'request')::uuid and item<>p_data->>'item') then
            raise exception 'Grant reference conflict';
          end if;
          insert into economy.entitlement_grants(user_id,item,kind,reference)
            values(player,p_data->>'item','admin','admin-item:'||(p_data->>'request')::uuid) on conflict do nothing;
        else
          amount:=(p_data->>'amount')::bigint;
          if amount is null or amount<=0 then raise exception 'A positive grant amount is required'; end if;
          entry:=economy.post(player,amount,p_operation,'administration','admin:'||(p_data->>'request')::uuid);
          result:=jsonb_build_object('id',entry.id,'balance',entry.balance_after::text);
        end if;
      end if;
    else raise exception 'Unknown economy operation';
  end case;
  insert into public.audit_log(actor,action,target_type,target_id,metadata)
    values(actor,'economy.'||p_operation,'economy',id_ref,p_data);
  return jsonb_build_object('ok',true,'id',id_ref,'result',result);
end;
$$;

create function public.economy_admin_read_v1(p_player uuid default null,p_query text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform economy.staff(auth.uid());
  return jsonb_build_object(
    'settings',(select to_jsonb(s)-'singleton' || jsonb_build_object('initial_distribution',s.initial_distribution::text,
      'daily_reward_cap',s.daily_reward_cap::text) from economy.settings s),
    'experiences',(select jsonb_agg(to_jsonb(e) order by e.key) from economy.experiences e),
    'categories',(select jsonb_agg(to_jsonb(c) order by c.key) from economy.categories c),
    'experience_categories',(select jsonb_agg(to_jsonb(e) order by e.experience,e.category) from economy.experience_categories e),
    'slots',(select jsonb_agg(to_jsonb(s) order by s.experience,s.key) from economy.slots s),
    'items',(select jsonb_agg(to_jsonb(i) order by i.key) from economy.items i),
    'compatibility',(select jsonb_agg(to_jsonb(c) order by c.item,c.experience) from economy.compatibility c),
    'listings',(select jsonb_agg(to_jsonb(l)-'price'-'stock' || jsonb_build_object('price',l.price::text,'stock',l.stock::text,
      'items',coalesce((select jsonb_agg(i.item order by i.item) from economy.listing_items i where i.listing=l.id),'[]'))
      order by l.starts_at desc,l.id) from economy.listings l),
    'event_types',(select jsonb_agg(to_jsonb(t)-'earning' || jsonb_build_object('earning',t.earning::text)
      order by t.experience,t.code) from economy.event_types t),
    'missions',(select jsonb_agg(to_jsonb(m)-'currency' || jsonb_build_object('currency',m.currency::text,
      'objectives',(select jsonb_agg(to_jsonb(o)-'mission' order by step) from economy.objectives o where o.mission=m.id),
      'items',coalesce((select jsonb_agg(i.item order by i.item) from economy.mission_items i where i.mission=m.id),'[]'),
      'prerequisites',coalesce((select jsonb_agg(p.required_key order by p.required_key) from economy.mission_prerequisites p where p.mission=m.id),'[]'))
      order by m.key,m.version desc) from economy.missions m),
    'players',(select jsonb_agg(to_jsonb(p) order by p.username) from (
      select id,username,display_name,player_id from public.profiles where p_query is not null
        and length(trim(p_query)) between 2 and 80 and position(lower(trim(p_query)) in lower(username||' '||display_name||' '||player_id))>0
      order by username limit 20) p),
    'player',case when p_player is not null then economy.account_payload(p_player)||jsonb_build_object(
      'ledger',(select jsonb_agg(to_jsonb(l)-'delta'-'balance_after' || jsonb_build_object('delta',l.delta::text,
        'balance_after',l.balance_after::text) order by at desc,id) from (
          select * from economy.ledger where user_id=p_player order by at desc,id limit 100) l),
      'purchases',(select jsonb_agg(to_jsonb(p)-'price' || jsonb_build_object('price',p.price::text) order by at desc,id)
        from (select * from economy.purchases where user_id=p_player order by at desc,id limit 100) p),
      'legacy_wallets',(select jsonb_agg(to_jsonb(w)-'balance' || jsonb_build_object('balance',w.balance::text,
        'legacy_delta',coalesce((select sum(delta)::text from public.wallet_ledger l where l.wallet_id=w.id),'0'),
        'conversion',to_jsonb(m))) from public.game_wallets w left join economy.legacy_wallet_transfers m on m.wallet=w.id
        where w.user_id=p_player),
      'rejected',(select jsonb_agg(to_jsonb(r) order by at desc,id) from (
        select * from economy.rejections where user_id=p_player order by at desc,id limit 50) r)
      ) end,
    'analytics',jsonb_build_object(
      'issued',(select coalesce(sum(delta) filter(where delta>0 and kind<>'refund'),0)::text from economy.ledger),
      'spent',(select coalesce(sum(-delta),0)::text from economy.ledger where kind='purchase'),
      'outstanding',(select coalesce(sum(balance),0)::text from economy.accounts),
      'issuance_by_source',(select jsonb_agg(to_jsonb(t) order by t.units::numeric desc) from (
        select kind,source,sum(delta)::text units from economy.ledger where delta>0 group by kind,source order by sum(delta) desc limit 100) t),
      'spending_by_category',(select jsonb_agg(to_jsonb(t) order by t.category) from (
        select p.category,sum(p.price)::text units from economy.purchases p
        where p.refunded_at is null group by p.category) t),
      'products',(select jsonb_agg(to_jsonb(t) order by t.purchases desc) from (
        select listing,max(name) name,count(*) purchases from economy.purchases where refunded_at is null group by listing order by count(*) desc limit 50) t),
      'cross_game_purchases',(select count(*) from economy.purchases p where p.refunded_at is null
        and cardinality(p.experiences)>1),
      'missions',(select jsonb_agg(to_jsonb(t) order by t.key,t.version desc) from (
        select m.key,m.version,count(r.id) participation,count(r.completed_at) completions,count(r.claimed_at) claims,
          round(count(r.completed_at)*100.0/nullif(count(r.id),0),2) completion_percent
        from economy.missions m left join economy.runs r on r.mission=m.id group by m.key,m.version) t),
      'rejected',(select jsonb_agg(to_jsonb(t) order by t.attempts desc) from (
        select operation,reason,count(*) attempts from economy.rejections where at>=now()-interval '30 days' group by operation,reason) t),
      'reconciliation',(select count(*) from economy.accounts a where a.balance<>coalesce((
        select sum(delta) from economy.ledger l where l.user_id=a.user_id),0))
    )
  );
end;
$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('economy-previews','economy-previews',true,5242880,array['image/png','image/jpeg','image/webp']);
create policy "economy preview artwork upload" on storage.objects for insert to authenticated
  with check(bucket_id='economy-previews' and (select public.data_api_token_audience_allowed())
    and (select public.is_admin()) and (storage.foldername(name))[1]=(select auth.uid())::text);

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname='economy'
  loop execute format('alter table economy.%I enable row level security',t.tablename); end loop;
end;
$$;
revoke all on all tables in schema economy from public,anon,authenticated,service_role;
revoke all on all functions in schema economy from public,anon,authenticated,service_role;
revoke all on function public.economy_admin_write_v1(text,jsonb),public.economy_admin_read_v1(uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function public.economy_admin_write_v1(text,jsonb),public.economy_admin_read_v1(uuid,text) to authenticated;

grant usage on schema economy to anon,authenticated;
grant execute on function economy.catalog() to anon,authenticated;
