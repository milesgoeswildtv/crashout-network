-- Extend the existing wallet, progression ledger, and entitlement catalog.
create table network_economy.coin_versions (
 version integer generated always as identity primary key,
 created_at timestamptz not null default clock_timestamp(),
 actor uuid references public.profiles on delete set null,
 reason text not null check (length(trim(reason)) between 3 and 500),
 mission_coin integer not null check (mission_coin between 1 and 100000),
 adventure_min integer not null check (adventure_min between 1 and 100000),
 adventure_max integer not null check (adventure_max between adventure_min and 100000),
 rare_units integer not null check (rare_units>=0),
 legendary_units integer not null check (legendary_units>=0),
 degen_units integer not null check (degen_units>=0),
 min_players integer not null check (min_players between 3 and 8),
 d_buy_in integer not null check (d_buy_in between 1 and 1000000),
 a_buy_in integer not null check (a_buy_in between d_buy_in and 1000000),
 o_buy_in integer not null check (o_buy_in between a_buy_in and 1000000),
 d_price integer not null check (d_price between 1 and 10000000),
 a_price integer not null check (a_price between d_price and 10000000),
 o_price integer not null check (o_price between a_price and 10000000),
 folded_enabled boolean not null,
 check (rare_units::bigint+legendary_units+degen_units<=1000000000)
);
insert into network_economy.coin_versions (
 reason,mission_coin,adventure_min,adventure_max,rare_units,legendary_units,degen_units,
 min_players,d_buy_in,a_buy_in,o_buy_in,d_price,a_price,o_price,folded_enabled
) values ('Unified CØIN defaults',50,20,30,20000,200,2,4,50,250,1500,5000,15000,50000,false);

create function network_economy.coin_config() returns network_economy.coin_versions
language sql stable set search_path='' as $$
 select v from network_economy.coin_versions v order by version desc limit 1
$$;

create function network_economy.cosmetic_price(p_item network_economy.items) returns integer
language sql stable set search_path='' as $$
 select coalesce(p_item.price_override,
   case when p_item.category<>'bundle' then
     case p_item.rarity when 'rare' then v.d_price when 'legendary' then v.a_price when 'degen' then v.o_price end
   end, (select price from network_economy.prices where category=p_item.category and rarity=p_item.rarity))
 from network_economy.coin_config() v
$$;

-- Keep the established market/earned contract and refine the earned acquisition path.
alter table network_economy.items add column acquisition_class text,
 add constraint network_item_acquisition_class check (acquisition_class is null or
  (case when acquisition='market' then acquisition_class='exchange'
   else acquisition_class in ('adventure','event','achievement') end));
update network_economy.items i set acquisition_class='adventure'
 where acquisition='earned' and exists(select from deoen_life.loot_pool p where p.product_id=i.product_id);

-- Migrate any historical game-scoped CØIN into the existing Network wallet. Keep
-- ledger IDs, receipts and entitlements, recording any pre-ledger opening balance.
do $$
declare legacy public.game_wallets; central_id uuid; difference bigint;
begin
 lock table public.game_wallets,public.wallet_ledger in share row exclusive mode;
 for legacy in select * from public.game_wallets where currency_code='COIN' and game_key is not null order by id loop
   insert into public.game_wallets(user_id,currency_code,balance) values (legacy.user_id,'COIN',legacy.balance)
   on conflict(user_id) where game_key is null do update set balance=public.game_wallets.balance+legacy.balance
   returning id into central_id;
   select legacy.balance-coalesce(sum(delta),0) into difference from public.wallet_ledger where wallet_id=legacy.id;
   update public.wallet_ledger set wallet_id=central_id where wallet_id=legacy.id;
   if difference<>0 then
     insert into public.wallet_ledger(wallet_id,delta,reason,idempotency_key,source,reference_id)
     values(central_id,difference,'Migrated legacy CØIN opening balance','coin-cutover:'||legacy.id,'legacy-opening',legacy.id);
   end if;
   delete from public.game_wallets where id=legacy.id;
 end loop;
 alter table public.game_wallets add constraint coin_is_central check (currency_code<>'COIN' or game_key is null);
end $$;

-- Standard objectives occupy positions 1–3 (active) and 4–6 (reserve).
-- Finished historical dailies remain claimable with their original snapshots.
alter table network_economy.assignments add column queue_slot integer check (queue_slot between 1 and 6),
 add column activated_at timestamptz,
 add constraint network_standard_slot check (queue_slot is null or
   (category='daily' and expires_at is null and completed_at is null and replaced_at is null
    and ((queue_slot<=3)=(activated_at is not null))));
alter table network_economy.assignments drop constraint assignments_user_id_mission_rotation_key;
create unique index network_legacy_assignment on network_economy.assignments(user_id,mission,rotation)
 where not (snapshot ? 'coin_version');
create unique index network_queue_position on network_economy.assignments(user_id,queue_slot) where queue_slot is not null;
create unique index network_queue_definition on network_economy.assignments(user_id,mission) where queue_slot is not null;
create table network_economy.mission_clocks (
 user_id uuid primary key references public.profiles on delete cascade,
 next_at timestamptz not null
);
with current_dailies as (
 select a.id,row_number() over(partition by a.user_id order by a.count desc,a.assigned_at,a.id) slot
 from network_economy.assignments a
 where a.category='daily' and a.completed_at is null and a.replaced_at is null and a.expires_at>clock_timestamp()
), cfg as (select * from network_economy.coin_config())
update network_economy.assignments a
 set queue_slot=d.slot,activated_at=a.assigned_at,expires_at=null,
     snapshot=a.snapshot||jsonb_build_object('coin',cfg.mission_coin,'coin_version',cfg.version)
from current_dailies d cross join cfg where a.id=d.id and d.slot<=3;
update network_economy.assignments set replaced_at=clock_timestamp()
 where category='daily' and completed_at is null and replaced_at is null and queue_slot is null;

alter table network_economy.missions add column exclusive_group text check (exclusive_group ~ '^[a-z0-9-]{1,48}$');

create function network_economy.assign_standard(p_user uuid,p_slot integer,p_at timestamptz,p_config network_economy.coin_versions)
returns boolean language plpgsql set search_path='' as $$
begin
 insert into network_economy.assignments(user_id,mission,category,rotation,snapshot,assigned_at,queue_slot,activated_at)
 select p_user,m.id,'daily',(p_at at time zone 'UTC')::date,
   to_jsonb(m)||jsonb_build_object('coin',p_config.mission_coin,'coin_version',p_config.version),
   p_at,p_slot,case when p_slot<=3 then p_at end
 from network_economy.missions m
 where m.category='daily' and network_economy.mission_eligible(p_user,m,p_at)
 and not exists (
   select from network_economy.assignments a where a.user_id=p_user and a.queue_slot is not null
    and (a.mission=m.id or (m.exclusive_group is not null and a.snapshot->>'exclusive_group'=m.exclusive_group) or (
      (a.snapshot->>'target')::int=m.target and a.snapshot->'conditions'=m.conditions
      and array[a.snapshot->>'event_code',a.snapshot->>'alternate_event'] && array[m.event_code,m.alternate_event]
    ))
 )
 order by -ln(greatest(random(),0.0000000001))/m.weight,m.id limit 1;
 return found;
end $$;

create function network_economy.reconcile_standard(p_user uuid,p_at timestamptz) returns void
language plpgsql set search_path='' as $$
declare due timestamptz; origin timestamptz; slot integer; cfg network_economy.coin_versions:=network_economy.coin_config();
 cadence constant interval:='8 hours';
begin
 perform network_economy.lock_member(p_user);
 select next_at into due from network_economy.mission_clocks where user_id=p_user;
 if not found then
   select least(p_at,greatest(p.created_at,v.created_at)) into origin
     from public.profiles p cross join network_economy.coin_versions v where p.id=p_user and v.version=1;
   for slot in select n from generate_series(1,3) n where not exists(
     select from network_economy.assignments where user_id=p_user and queue_slot=n
   ) order by n loop
     exit when not network_economy.assign_standard(p_user,slot,origin,cfg);
   end loop;
   -- Members with no eligible objectives can initialize when a source becomes available.
   if not exists(select from network_economy.assignments where user_id=p_user and queue_slot=1) then
     for slot in 1..3 loop
       exit when not network_economy.assign_standard(p_user,slot,p_at,cfg);
     end loop;
     if not exists(select from network_economy.assignments where user_id=p_user and queue_slot=1) then return; end if;
     origin:=p_at;
   end if;
   due:=origin+cadence;
   insert into network_economy.mission_clocks values(p_user,due);
 end if;
 if due>p_at then return; end if;
 for slot in select n from generate_series(1,6) n where not exists (
   select from network_economy.assignments where user_id=p_user and queue_slot=n
 ) order by n loop
   exit when due>p_at or not network_economy.assign_standard(p_user,slot,due,cfg);
   due:=due+cadence;
 end loop;
 -- Consume elapsed ticks even at capacity or when the eligible pool is exhausted.
 if due<=p_at then
   due:=date_bin(cadence,p_at,due)+cadence;
 end if;
 update network_economy.mission_clocks set next_at=due where user_id=p_user;
end $$;

create or replace function network_economy.coin(p_user uuid,p_delta bigint,p_source text,p_ref uuid,p_reason text,p_reversal uuid default null)
returns uuid language plpgsql set search_path='' as $$
declare wallet uuid; entry uuid; prior public.wallet_ledger; key text := 'network:'||p_user||':'||p_source||':'||p_ref;
begin
 if p_delta=0 then return null; end if;
 perform network_economy.lock_member(p_user);
 select * into prior from public.wallet_ledger where idempotency_key=key;
 if found then
   if (prior.delta,prior.source,prior.reference_id,prior.reason,prior.reversal_of)
     is distinct from (p_delta,p_source,p_ref,p_reason,p_reversal) then
     raise exception 'CØIN transaction reference already used';
   end if;
   return prior.id;
 end if;
 insert into public.game_wallets(user_id,game_key,currency_code) values(p_user,null,'COIN')
 on conflict(user_id) where game_key is null do nothing;
 update public.game_wallets set balance=balance+p_delta
 where user_id=p_user and game_key is null and balance+p_delta>=0 returning id into wallet;
 if not found then raise exception 'Insufficient CØIN' using errcode='P0001'; end if;
 insert into public.wallet_ledger(wallet_id,delta,source,reference_id,reason,idempotency_key,reversal_of)
 values(wallet,p_delta,p_source,p_ref,p_reason,key,p_reversal) returning id into entry;
 return entry;
end $$;

create or replace function network_economy.grant_item(p_user uuid,p_item uuid,p_source text,p_ref uuid)
returns void language sql set search_path='' as $$
 insert into public.player_inventory(user_id,game_key,product_id,item_key,item_type,quantity,item_metadata)
 select p_user,p.game_key,p.id,p.item_key,p.item_type,1,p.item_metadata||jsonb_build_object(
    'network_source',p_source,'network_reference',p_ref)
 from public.shop_products p left join network_economy.items i on i.product_id=p.id
 where p.id=p_item
   and (i.acquisition_class is distinct from 'adventure' or p_source='deoen-adventure')
   and (i.acquisition_class is distinct from 'event' or (p_source='mission' and exists(
     select from network_economy.assignments a where a.id=p_ref and a.user_id=p_user and a.category='event'
   )))
 on conflict(user_id,product_id) do nothing
$$;

-- Keep the Fashion release's personalized set quote on both sides of checkout.
create function network_economy.exchange_price(p_user uuid,p_product public.shop_products,p_item network_economy.items)
returns bigint language sql stable set search_path='' as $$
 select case when p_product.item_metadata->>'completion_price'='proportional'
   then network_economy.remaining_set_price(p_user,p_product.id,network_economy.cosmetic_price(p_item))
   else network_economy.cosmetic_price(p_item) end
$$;

create or replace function network_economy.catalog(p_user uuid,p_owned boolean) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(row) order by row.featured desc,row.created_at desc,row.name),'[]')
 from (
   select p.id,p.name,p.description,p.created_at,i.category,i.acquisition,i.featured,i.asset,i.preview,i.placeholder,
    i.collection_id,c.name as collection_name,r.id as rarity,r.name as rarity_name,r.color,
    case when i.acquisition='market' then network_economy.exchange_price(p_user,p,i) end as price,
    coalesce(i.acquisition_class,case when i.acquisition='market' then 'exchange' else 'achievement' end) as acquisition_class,l.layout_key,a.manifest,
    v.acquired_at, coalesce(v.item_metadata->>'network_source','legacy') as source,
    array(select destination from network_economy.compatibility where product_id=p.id order by destination) as games,
    array(select context from network_economy.equipped where user_id=p_user and product_id=p.id order by context) as equipped,
    i.prerequisite is null or exists(select from public.player_inventory q where q.user_id=p_user and q.product_id=i.prerequisite) as eligible
   from public.shop_products p join network_economy.items i on i.product_id=p.id
   join network_economy.rarities r on r.id=i.rarity
   left join network_economy.collections c on c.id=i.collection_id
   left join network_economy.profile_layouts l on l.product_id=i.product_id
   left join network_economy.profile_assets a on a.product_id=i.product_id
   left join public.player_inventory v on v.user_id=p_user and v.product_id=p.id
   where (p_owned and v.product_id is not null) or (
     not p_owned and i.published and i.acquisition='market' and not i.placeholder
     and (i.category<>'profile-layout' or l.product_id is not null)
     and coalesce(i.available_from,'-infinity')<=now() and coalesce(i.available_until,'infinity')>now()
   )
 ) row
$$;

create or replace function public.network_purchase_v1(p_product uuid,p_request uuid,p_quote bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); product public.shop_products; item network_economy.items;
 previous public.shop_purchases; cost bigint; sale uuid; child uuid;
begin
 if p_request is null or p_quote is null then raise exception 'A purchase confirmation is required'; end if;
 perform network_economy.lock_member(actor);
 select * into previous from public.shop_purchases where user_id=actor and request_id=p_request;
 if found then
   if previous.product_id<>p_product or previous.unit_price<>p_quote then raise exception 'Purchase reference already used'; end if;
   return jsonb_build_object('id',previous.id,'price',previous.total_price);
 end if;
 perform network_economy.require_enabled();
 select * into strict product from public.shop_products where id=p_product for update;
 select * into strict item from network_economy.items where product_id=p_product for share;
 if not item.published or item.acquisition<>'market' or item.placeholder or
    coalesce(item.available_from,'-infinity')>now() or coalesce(item.available_until,'infinity')<=now()
    or (product.game_key='guest-list' and not exists(select 1 from public.guest_armory_catalog where product_id=p_product and slot<>'bundle')) then
   raise exception 'Item unavailable';
 end if;
 cost:=network_economy.exchange_price(actor,product,item);
 if cost is null or cost<>p_quote then raise exception 'Price changed. Refresh and confirm the new price.'; end if;
 if exists(select from network_economy.bundle_members b join network_economy.items i on i.product_id=b.member
     where b.bundle=p_product and i.acquisition<>'market') then raise exception 'Item unavailable'; end if;
 if product.stock_remaining=0 then raise exception 'Item out of stock'; end if;
 if exists(select from public.player_inventory where user_id=actor and product_id=p_product) then raise exception 'Item already owned'; end if;
 if item.prerequisite is not null and not exists(select from public.player_inventory where user_id=actor and product_id=item.prerequisite) then
   raise exception 'Ownership requirement has not been met';
 end if;
 insert into public.shop_purchases(user_id,game_key,product_id,currency_code,quantity,unit_price,total_price,request_id)
 values(actor,product.game_key,p_product,'COIN',1,cost,cost,p_request) returning id into sale;
 perform network_economy.coin(actor,-cost,'purchase',sale,'Marketplace purchase');
 perform network_economy.grant_item(actor,p_product,'purchase',sale);
 for child in select member from network_economy.bundle_members where bundle=p_product loop
   perform network_economy.grant_item(actor,child,'purchase',sale);
 end loop;
 if product.stock_remaining is not null then
   update public.shop_products set stock_remaining=stock_remaining-1 where id=p_product;
 end if;
 return jsonb_build_object('id',sale,'price',cost);
end $$;

create or replace function public.purchase_shop_product(p_product_id uuid,p_quantity integer default 1)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); destination public.game_key; currency text;
begin
 perform network_economy.lock_member(actor);
 select game_key,currency_code into destination,currency from public.shop_products where id=p_product_id for update;
 if found and (destination is null or currency='COIN' or exists(select from network_economy.items where product_id=p_product and acquisition<>'market')) then raise exception 'Use the NetwØrk marketplace'; end if;
 if exists(select from network_economy.items where product_id=p_product_id) and
    (p_quantity<>1 or exists(select from public.player_inventory where user_id=actor and product_id=p_product_id)) then
   raise exception 'One entitlement per account';
 end if;
 return network_economy.purchase_shop_product(p_product_id,p_quantity);
end $$;

create or replace function network_economy.save_item(p jsonb) returns text language plpgsql set search_path='' as $$
declare item network_economy.items; product public.shop_products; id uuid; games text[]; members uuid[];
begin
 item:=jsonb_populate_record(null::network_economy.items,p);
 select array(select jsonb_array_elements_text(coalesce(p->'games','[]'))) into games;
 select array(select value::uuid from jsonb_array_elements_text(coalesce(p->'members','[]'))) into members;
 if cardinality(games)>30 or cardinality(members)>30 or item.prerequisite=item.product_id or
    (item.category='bundle') <> (cardinality(members)>0) or
    (item.category='bundle' and item.acquisition<>'market') or
    exists(select from unnest(members) member left join network_economy.items m on m.product_id=member
      where m.product_id is null or m.category='bundle' or m.acquisition<>'market' or m.placeholder) then
   raise exception 'Invalid compatibility, requirements or bundle contents';
 end if;
 if item.acquisition='market' and item.published and (item.placeholder or item.asset is null
    or network_economy.cosmetic_price(item) is null) then
   raise exception 'Publishing requires a finished asset and a configured price';
 end if;
 if item.product_id is null then
   insert into public.shop_products(sku,name,description,currency_code,price,item_type,item_key)
   values(p->>'sku',p->>'name',coalesce(p->>'description',''),'COIN',1,
     case when item.category='bundle' then 'bundle' else 'cosmetic' end,lower(p->>'sku')) returning shop_products.id into id;
 else
   select * into strict product from public.shop_products where shop_products.id=item.product_id for update;
   id:=product.id;
   if product.game_key is not null and (product.item_type not in ('cosmetic','unlock') or item.acquisition<>'market'
      or (product.game_key='guest-list' and not exists(select from public.guest_armory_catalog
          where product_id=product.id and slot<>'bundle'))) then
     raise exception 'Adopt an existing published cosmetic or unlock; destination bundles use their own entitlement rules';
   end if;
   if exists(select from network_economy.items i where i.product_id=id and
       (i.category<>item.category or i.acquisition<>item.acquisition
        or (i.acquisition_class is not null and item.acquisition_class is not null and i.acquisition_class<>item.acquisition_class))) then
     raise exception 'Item category and acquisition are fixed after creation';
   end if;
   if product.game_key is null then
     update public.shop_products set name=p->>'name',description=coalesce(p->>'description',''),updated_at=now() where shop_products.id=id;
   elsif not exists(select from public.network_destinations d where d.game_key=product.game_key and d.slug=any(games)) then
     raise exception 'Compatibility must include the original destination';
   end if;
 end if;
 insert into network_economy.items values(id,item.rarity,item.category,item.acquisition,item.collection_id,item.price_override,
   item.asset,item.preview,coalesce(item.placeholder,false),coalesce(item.featured,false),coalesce(item.published,false),
   item.available_from,item.available_until,item.prerequisite,item.acquisition_class)
 on conflict(product_id) do update set rarity=excluded.rarity,collection_id=excluded.collection_id,
   price_override=excluded.price_override,asset=excluded.asset,preview=excluded.preview,placeholder=excluded.placeholder,
   featured=excluded.featured,published=excluded.published,available_from=excluded.available_from,
   available_until=excluded.available_until,prerequisite=excluded.prerequisite,
   acquisition_class=coalesce(excluded.acquisition_class,network_economy.items.acquisition_class);
 delete from network_economy.compatibility where product_id=id;
 insert into network_economy.compatibility select id,g from unnest(games) g;
 delete from network_economy.bundle_members where bundle=id;
 insert into network_economy.bundle_members select id,m from unnest(members) m;
 delete from network_economy.equipped eq where eq.product_id=id and
   (coalesce(item.placeholder,false) or not network_economy.compatible(id,eq.context));
 return id::text;
end $$;

create or replace function network_economy.rotate(p_user uuid,p_time timestamptz) returns void
language plpgsql set search_path='' as $$
declare category_key text; starts date; deadline timestamptz; slots integer; taken integer;
begin
 perform network_economy.lock_member(p_user);
 perform network_economy.reconcile_standard(p_user,p_time);
 foreach category_key in array array['weekly','street','event'] loop
   starts:=case category_key when 'daily' then (p_time at time zone 'UTC')::date
    when 'weekly' then date_trunc('week',p_time at time zone 'UTC')::date else '-infinity'::date end;
   deadline:=case category_key when 'daily' then (starts+1)::timestamp at time zone 'UTC'
    when 'weekly' then (starts+7)::timestamp at time zone 'UTC' else null end;
   select case category_key when 'daily' then daily_slots when 'weekly' then weekly_slots else null end
    into slots from network_economy.settings;
   select count(*) into taken from network_economy.assignments a
     where a.user_id=p_user and a.category=category_key and a.rotation=starts and a.replaced_at is null;
   insert into network_economy.assignments(user_id,mission,category,rotation,snapshot,assigned_at,expires_at)
   select p_user,m.id,m.category,starts,to_jsonb(m),p_time,least(deadline,m.ends_at)
   from network_economy.missions m
   where m.category=category_key and network_economy.mission_eligible(p_user,m,p_time)
     and not exists(select from network_economy.assignments a where a.user_id=p_user and a.mission=m.id and a.rotation=starts)
   order by case when slots is not null then -ln(greatest(random(),0.0000000001))/m.weight end,m.id
   limit greatest(slots-taken,0) + case when slots is null then 100000 else 0 end
   on conflict do nothing;
 end loop;
end $$;

create or replace function network_economy.progress(p_user uuid,p_code text,p_time timestamptz,p_metadata jsonb)
returns integer language plpgsql set search_path='' as $$
declare affected integer; finished_categories text[]; finished_ids uuid[]; completed_id uuid; slot integer; held uuid;
begin
 with updated as (
   update network_economy.assignments a
   set count=a.count+1,completed_at=case when a.count+1=(snapshot->>'target')::int then clock_timestamp() end,
       queue_slot=case when a.count+1<(snapshot->>'target')::int then a.queue_slot end
   where a.user_id=p_user and a.completed_at is null and a.replaced_at is null
     and (a.category<>'daily' or (a.queue_slot<=3 and p_time>=a.activated_at))
     and coalesce(a.expires_at,'infinity')>greatest(p_time,now())
     and (p_time>=a.assigned_at or (a.category in ('daily','weekly','street') and
          p_time>=a.assigned_at-interval '10 minutes' and (p_time at time zone 'UTC')::date>=a.rotation
          and not exists(select from network_economy.rerolls r
            join network_economy.assignments old on old.id=r.assignment
            where r.user_id=p_user and r.rotation=a.rotation and old.replaced_at=a.assigned_at)))
     and p_time>=coalesce((a.snapshot->>'starts_at')::timestamptz,'-infinity')
     and (a.snapshot->>'event_code'=p_code or a.snapshot->>'alternate_event'=p_code)
     and p_metadata @> (a.snapshot->'conditions')
   returning a.id,a.category,a.completed_at
 )
 select count(*)::int,array_agg(category) filter (where completed_at is not null)
  , array_agg(id) filter (where completed_at is not null and category='daily')
 into affected,finished_categories,finished_ids from updated;
 if finished_ids is not null then
   foreach completed_id in array finished_ids loop
     -- The claim implementation also handles existing XP and ownership grants.
     perform network_economy.award_mission(p_user,completed_id);
   end loop;
   for slot in select n from generate_series(1,3) n where not exists (
     select from network_economy.assignments where user_id=p_user and queue_slot=n
   ) order by n loop
     select id into held from network_economy.assignments where user_id=p_user and queue_slot>3 order by assigned_at,queue_slot limit 1;
     exit when held is null;
     update network_economy.assignments set queue_slot=slot,activated_at=greatest(clock_timestamp(),p_time+interval '1 microsecond')
       where id=held;
   end loop;
 end if;
 if p_code<>'network.mission_completed' and finished_categories is not null then
   perform network_economy.progress(p_user,'network.mission_completed',now(),jsonb_build_object('category',category))
    from unnest(finished_categories) category;
 end if;
 return affected;
end $$;

create function network_economy.award_mission(actor uuid,p_id uuid) returns jsonb
language plpgsql set search_path='' as $$
declare a network_economy.assignments; reward uuid; coin integer; xp integer;
begin
 perform network_economy.lock_member(actor);
 select * into a from network_economy.assignments where user_id=actor and id=p_id;
 if a.completed_at is null then raise exception 'Mission is unavailable or incomplete'; end if;
 coin:=(a.snapshot->>'coin')::int; xp:=(a.snapshot->>'xp')::int;
 if a.claimed_at is null then
   perform network_economy.require_enabled();
   update network_economy.assignments set claimed_at=now() where id=a.id;
   perform network_economy.coin(actor,coin,'mission',a.id,a.snapshot->>'name');
   perform network_economy.add_xp(actor,xp,'mission',a.id,a.snapshot->>'name');
   for reward in select value::uuid from jsonb_array_elements_text(a.snapshot->'rewards') loop
     perform network_economy.grant_item(actor,reward,'mission',a.id);
   end loop;
 end if;
 return jsonb_build_object('coin',coin,'xp',xp,'rep',network_economy.rep(actor),'rewards',a.snapshot->'rewards');
end $$;

create or replace function public.network_claim_v1(p_id uuid) returns jsonb
language sql security definer set search_path='' as $$
 select network_economy.award_mission(network_economy.member(),p_id)
$$;
-- Keep the compatibility RPC while removing timer resets from the standard queue.
create or replace function public.network_reroll_v1(p_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
begin
 perform network_economy.member();
 raise exception 'Standard objectives cannot be rerolled';
end $$;

create or replace function public.network_member_economy_v1() returns jsonb
language plpgsql security definer set search_path='' set jit=off as $$
declare actor uuid:=network_economy.member(); config network_economy.settings; today date:=(now() at time zone 'UTC')::date;
begin
 select * into config from network_economy.settings;
 if config.enabled then
   perform network_economy.rotate(actor,clock_timestamp());
   perform network_economy.unlock(actor);
 end if;
 return jsonb_build_object(
   'enabled',config.enabled,'names',config.names,'rep',network_economy.rep(actor),'server_now',now(),
   'mission_next_at',(select next_at from network_economy.mission_clocks where user_id=actor
     and (select count(*) from network_economy.assignments where user_id=actor and queue_slot is not null)<6),
   'mission_queue',true,
   'weekly_reset',(date_trunc('week',today::timestamp)+interval '1 week') at time zone 'UTC',
   'reroll',false,
   'balance',coalesce((select balance from public.game_wallets where user_id=actor and game_key is null),0),
   'folded_holds',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'tier',t.tier,'amount',t.buy_in,
     'deadline',t.deadline,'expired',t.deadline<=clock_timestamp()) order by t.created_at desc)
     from network_economy.folded_seats s join network_economy.folded_tables t on t.id=s.table_id
     where s.user_id=actor and s.refund is null and t.status in ('open','started')),'[]'),
   'unclaimed',(select count(*) from network_economy.assignments where user_id=actor and completed_at is not null and claimed_at is null),
   'history',coalesce((select jsonb_agg(to_jsonb(q)) from (
     select l.id,l.delta,l.source,l.reference_id,l.reason,l.created_at from public.wallet_ledger l
     join public.game_wallets w on w.id=l.wallet_id where w.user_id=actor and w.game_key is null
     order by l.created_at desc,l.id limit 50) q),'[]'),
   'catalog',case when config.enabled then network_economy.catalog(actor,false) else '[]'::jsonb end,
   'stash',network_economy.catalog(actor,true),
   'milestones',coalesce((select jsonb_agg(jsonb_build_object('level',m.level,'id',p.id,'name',p.name,'placeholder',i.placeholder,
      'status',case when exists(select from network_economy.equipped where user_id=actor and product_id=p.id) then 'equipped'
      when exists(select from network_economy.milestone_grants g where g.user_id=actor and g.level=m.level and g.product_id=p.id) then 'unlocked'
      when (network_economy.rep(actor)->>'level')::int>=m.level then 'available' else 'locked' end)
      order by m.level,p.name) from network_economy.milestones m join public.shop_products p on p.id=m.product_id
      join network_economy.items i on i.product_id=p.id),'[]'),
   'missions',coalesce((select jsonb_agg(to_jsonb(q)) from (
     select a.id,a.snapshot->>'name' as name,a.snapshot->>'description' as description,
      a.category,a.queue_slot,a.snapshot->>'destination' as game,
      a.snapshot->>'difficulty' as difficulty,(a.snapshot->>'target')::int as target,a.count,
      (a.snapshot->>'coin')::int as coin,(a.snapshot->>'xp')::int as xp,a.expires_at,
      coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'rarity',r.name,'color',r.color))
        from jsonb_array_elements_text(a.snapshot->'rewards') v
        join public.shop_products p on p.id=v.value::uuid join network_economy.items i on i.product_id=p.id
        join network_economy.rarities r on r.id=i.rarity),'[]') as rewards,
      case when a.claimed_at is not null then 'claimed' when a.completed_at is not null then 'completed'
        when a.queue_slot>3 then 'reserve'
        when a.replaced_at is not null then 'replaced' when a.expires_at<=now() then 'expired'
        when a.count>0 then 'in progress' else 'available' end as status
     from network_economy.assignments a where a.user_id=actor
       and (a.queue_slot is not null or a.completed_at is not null and a.claimed_at is null or category='street' or a.assigned_at>now()-interval '30 days')
     union all
     select null,m.name,m.description,m.category,null,m.destination,m.difficulty,m.target,0,m.coin,m.xp,m.ends_at,
       '[]'::jsonb,'locked'
     from network_economy.missions m where m.state='active' and m.category in ('street','event')
      and not exists(select from network_economy.assignments a where a.user_id=actor and a.mission=m.id)
     order by expires_at desc nulls last,name
   ) q),'[]'));
end $$;

create or replace function deoen_life.eligible_cosmetics(actor uuid,p_premise text)
returns table(product_id uuid,rarity text,name text)
language sql stable set search_path='' as $$
  select item.product_id,item.rarity,p.name from deoen_life.loot_pool pool
  join network_economy.items item using(product_id)
  join network_economy.degen_parts part using(product_id)
  join public.shop_products p on p.id=item.product_id
  where pool.premise_id=p_premise and p.game_key is null and item.published
    and item.acquisition_class='adventure' and not item.placeholder
    and (p.stock_remaining is null or p.stock_remaining>0)
    and (item.available_from is null or item.available_from<=statement_timestamp())
    and (item.available_until is null or item.available_until>statement_timestamp())
    and (item.prerequisite is null or exists(select from public.player_inventory i
      where i.user_id=actor and i.product_id=item.prerequisite and i.quantity>0))
    and not exists(select from public.player_inventory i where i.user_id=actor and i.product_id=item.product_id)
$$;

create or replace function public.deoen_offers_v1() returns jsonb
language plpgsql security definer set search_path='' set jit=off as $$
declare actor uuid := network_economy.member(); offer deoen_life.offers; selected jsonb; level_now integer; config network_economy.coin_versions:=network_economy.coin_config();
begin
  perform deoen_life.ensure_companion(actor);
  perform network_economy.lock_member(actor);
  if exists(select from deoen_life.adventures where user_id=actor and claimed_at is null) then
    return jsonb_build_object('state',deoen_life.state(actor),'choices','[]'::jsonb);
  end if;
  select * into offer from deoen_life.offers where user_id=actor and valid_until>clock_timestamp() and (choices->0->>'coin_version')::int=config.version;
  if not found then
    level_now := (deoen_life.progress(actor)->>'level')::integer;
    select jsonb_agg(to_jsonb(choice)) into selected from (
      select p.id,p.title,p.description,p.rarity,r.name rarity_name,r.color,p.duration_seconds,
        p.xp,config.adventure_min as coin_min,config.adventure_max as coin_max,
        true as coin_possible,config.version as coin_version,
        exists(select from deoen_life.eligible_cosmetics(actor,p.id) e
          where case e.rarity when 'rare' then config.rare_units when 'legendary' then config.legendary_units
            when 'degen' then config.degen_units else 0 end>0) as cosmetic_possible
      from deoen_life.premises p join network_economy.rarities r on r.id=p.rarity
      where p.enabled and p.min_level<=level_now order by random() limit 3
    ) choice;
    if coalesce(jsonb_array_length(selected),0)<>3 then raise exception 'Adventures are unavailable'; end if;
    insert into deoen_life.offers(user_id,choices,valid_until) values (actor,selected,clock_timestamp()+interval '30 minutes')
      on conflict(user_id) do update set id=excluded.id,choices=excluded.choices,valid_until=excluded.valid_until
      returning * into offer;
  end if;
  return jsonb_build_object('offer_id',offer.id,'choices',offer.choices,'state',deoen_life.state(actor));
end $$;

create function deoen_life.central_loot_rates(p_config network_economy.coin_versions) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('rarity',r.rarity,'units',r.units,
   'qualifies_for_announcement',coalesce(policy.qualifies_for_announcement,false)) order by r.units,r.rarity),'[]')
 from (values ('rare',p_config.rare_units),('legendary',p_config.legendary_units),
   ('degen',p_config.degen_units)) r(rarity,units)
 left join deoen_life.cosmetic_rates policy using(rarity)
 where r.units>0
$$;
revoke all on function deoen_life.central_loot_rates(network_economy.coin_versions) from public,anon,authenticated;

create or replace function public.deoen_start_v1(p_offer uuid,p_choice text) returns jsonb
language plpgsql security definer set search_path='' set jit=off as $$
declare actor uuid := network_economy.member(); premise deoen_life.premises; rates jsonb; started timestamptz; config network_economy.coin_versions:=network_economy.coin_config();
begin
  perform deoen_life.ensure_companion(actor);
  perform network_economy.lock_member(actor);
  perform network_economy.require_enabled();
  if not exists(select from network_economy.degen_loadouts where user_id=actor and active)
    then raise exception 'Equip a Workshop fit first'; end if;
  if exists(select from deoen_life.adventures where user_id=actor and claimed_at is null)
    then raise exception 'Your DeØen already has a trip'; end if;
  if not exists(select from deoen_life.offers o, jsonb_array_elements(o.choices) c
    where o.user_id=actor and o.id=p_offer and o.valid_until>clock_timestamp() and c->>'id'=p_choice and (c->>'coin_version')::int=config.version)
    then raise exception 'These choices expired. Reopen Bad DecisiØns.'; end if;
  select * into premise from deoen_life.premises where id=p_choice and enabled
    and min_level<=(deoen_life.progress(actor)->>'level')::integer;
  if not found then raise exception 'This trip is unavailable'; end if;
  rates := deoen_life.central_loot_rates(config);
  started := clock_timestamp();
  insert into deoen_life.adventures(user_id,premise_id,configuration,started_at,ready_at)
    values(actor,premise.id,to_jsonb(premise)||jsonb_build_object('cosmetic_rates',rates,'coin_version',config.version,
      'coin_min',config.adventure_min,'coin_max',config.adventure_max,'coin_units',1000000000),
      started,started+make_interval(secs=>premise.duration_seconds));
  delete from deoen_life.offers where user_id=actor;
  return deoen_life.state(actor);
end $$;

alter table deoen_life.settlements add column cosmetic_roll integer check (cosmetic_roll between 0 and 999999999),
 add column rolled_rarity text references network_economy.rarities;
-- Already settled adventures retain their reports and existing ledger entries.
update deoen_life.adventures a set configuration=a.configuration||jsonb_build_object(
 'coin_min',v.adventure_min,'coin_max',v.adventure_max,'coin_units',1000000000,'coin_version',v.version,
 'cosmetic_rates',deoen_life.central_loot_rates(v))
from network_economy.coin_config() v where a.claimed_at is null;

create or replace function public.deoen_claim_v1(p_adventure uuid) returns jsonb
language plpgsql security definer set search_path='' set jit=off as $$
declare actor uuid := network_economy.member(); trip deoen_life.adventures; story jsonb; final_report jsonb;
  coin integer; coin_width integer; draw integer; cosmetic_roll integer; tier jsonb; product uuid; cosmetic text;
  ledger uuid; discovery uuid; xp integer; relation record;
begin
  perform deoen_life.ensure_companion(actor);
  perform network_economy.lock_member(actor);
  select * into trip from deoen_life.adventures where id=p_adventure and user_id=actor for update;
  if not found then raise exception 'This trip is unavailable' using errcode='P0002'; end if;
  if trip.claimed_at is not null then return trip.report; end if;
  if clock_timestamp()<trip.ready_at then raise exception 'Your DeØen is still out'; end if;
  perform network_economy.require_enabled();

  xp := (trip.configuration->>'xp')::integer;
  coin_width := (trip.configuration->>'coin_max')::integer-(trip.configuration->>'coin_min')::integer+1;
  loop
    draw := deoen_life.roll();
    exit when draw<1000000000-(1000000000%coin_width);
  end loop;
  coin := (trip.configuration->>'coin_min')::integer+draw%coin_width;
  cosmetic_roll := deoen_life.roll();
  tier := deoen_life.cosmetic_tier(trip.configuration->'cosmetic_rates',cosmetic_roll);
  if tier is not null then
    select e.product_id,e.name into product,cosmetic from deoen_life.eligible_cosmetics(actor,trip.premise_id) e
      where e.rarity=tier->>'rarity' order by deoen_life.seed_order(trip.seed,'loot',e.product_id::text) limit 1;
  end if;
  if product is not null then
    -- Serialize limited stock with other claimants and with catalog writes.
    perform from public.shop_products where id=product for update;
    perform from network_economy.items item where item.product_id=product for share;
    if exists(select from deoen_life.eligible_cosmetics(actor,trip.premise_id) e
      where e.product_id=product and e.rarity=tier->>'rarity') then
      update public.shop_products set stock_remaining=stock_remaining-1 where id=product and stock_remaining is not null;
    else
      product := null;
      cosmetic := null;
    end if;
  end if;
  ledger := network_economy.coin(actor,coin,'deoen-adventure',trip.id,'DeØen adventure recovery');
  if product is not null then
    perform network_economy.grant_item(actor,product,'deoen-adventure',trip.id);
    insert into deoen_life.discoveries(adventure_id,discoverer,deoen_id,product_id,rarity)
      select trip.id,actor,c.id,product,tier->>'rarity' from deoen_life.companions c where c.user_id=actor
      returning id into discovery;
    if (tier->>'qualifies_for_announcement')::boolean and
      (select discovery_announcements from deoen_life.companions where user_id=actor) then
      insert into deoen_life.discovery_events(discovery_id) values(discovery);
    end if;
  end if;
  story := deoen_life.story(trip,coin,cosmetic);
  final_report := jsonb_build_object('id',trip.id,'title',trip.configuration->>'title','ready_at',trip.ready_at,
    'rarity',trip.configuration->>'rarity','story',story->'paragraphs','location',story->>'location_name',
    'associates',jsonb_build_array(story->>'contact_name',story->>'accomplice_name'),
    'coin',coin,'xp',xp,'cosmetic',cosmetic,'product_id',product,'discovery_id',discovery);
  update deoen_life.adventures set claimed_at=clock_timestamp(), report=final_report, signature=story->>'signature'
    where id=trip.id;
  insert into deoen_life.settlements(adventure_id,coin,wallet_entry,xp,product_id,cosmetic_roll,rolled_rarity)
  values(trip.id,coin,ledger,xp,product,cosmetic_roll,tier->>'rarity');
  perform network_economy.rotate(actor,clock_timestamp());
  perform network_economy.progress(actor,'network.adventure_completed',clock_timestamp(),'{}');
  for relation in select * from (values
    (story->>'contact','contact',(story->>'affinity')::integer),
    (story->>'accomplice','accomplice',1)
  ) v(character_id,role,delta) loop
    insert into deoen_life.encounters values(trip.id,relation.character_id,story->>'location',story->>'event_id',
      relation.role,relation.delta);
    insert into deoen_life.relationships as r values(actor,relation.character_id,relation.delta,1,trip.ready_at)
      on conflict(user_id,character_id) do update set affinity=greatest(-10,least(10,r.affinity+excluded.affinity)),
        visits=r.visits+1,last_seen=excluded.last_seen;
  end loop;
  perform deoen_life.grant_xp(actor,'adventure',trip.id,xp);
  return final_report;
end $$;

-- Internal and adapter facts feed the same progression machinery.
alter table network_economy.event_types drop constraint event_types_check;
alter table network_economy.event_types add check (
 (destination is null and code in ('network.mission_completed','network.match_completed','network.match_won',
    'network.adventure_completed')) or
 (destination is not null and split_part(code,'.',1)=destination));
insert into network_economy.event_types(code,verified) values('network.adventure_completed',true);
insert into network_economy.event_types(code,destination,multiplicity)
select s.destination||'.'||e.code,s.destination,e.multiplicity from network_economy.sources s cross join (values
 ('match_completed','match'),('match_won','match'),('role_played','objective'),('tournament_completed','match'),
 ('objective_completed','objective'),('adventure_completed','match'),('achievement_unlocked','objective')
) e(code,multiplicity) on conflict do nothing;

insert into network_economy.missions(code,name,description,category,event_code,target,difficulty,coin,xp,state,weight)
select code,name,description,'daily',event,target,'standard',cfg.mission_coin,50,'active',weight
from (values
 ('standard-adventure-1','Bad Decisiøn','Complete a Bad Decisiøns adventure.','network.adventure_completed',1,4),
 ('standard-adventure-2','Double Trouble','Complete two Bad Decisiøns adventures.','network.adventure_completed',2,3),
 ('standard-adventure-3','Out and About','Complete three Bad Decisiøns adventures.','network.adventure_completed',3,2),
 ('standard-adventure-4','Afterhøurs Regular','Complete four Bad Decisiøns adventures.','network.adventure_completed',4,1),
 ('standard-adventure-5','Out Late','Complete five Bad Decisiøns adventures.','network.adventure_completed',5,1),
 ('standard-adventure-6','Collect the Stories','Complete six Bad Decisiøns adventures.','network.adventure_completed',6,1),
 ('standard-match-1','Show Up','Finish a match in a connected game.','network.match_completed',1,4),
 ('standard-match-3','Stay in Play','Finish three matches in connected games.','network.match_completed',3,3)
) seed(code,name,description,event,target,weight) cross join network_economy.coin_config() cfg
on conflict(code) do nothing;



create or replace function network_economy.source_ready(p_event text) returns boolean language sql stable set search_path='' as $$
 select exists(select from network_economy.event_types e
   left join network_economy.sources s on s.destination=e.destination
   left join public.network_destination_catalog_v1 c on c.slug=s.destination
   where e.code=p_event and e.verified and (
    e.code in ('network.mission_completed','network.adventure_completed') or (s.enabled and c.availability='available')
    or (e.destination is null and exists(select from network_economy.event_types g
      join network_economy.sources enabled_source on enabled_source.destination=g.destination
      join public.network_destination_catalog_v1 listed on listed.slug=g.destination
      where g.verified and enabled_source.enabled and listed.availability='available'
        and split_part(g.code,'.',2)=split_part(p_event,'.',2)))
   ))
$$;
create or replace function network_economy.receive(p_destination text,p_event text,p_version integer,p_code text,p_match text,
 p_identity text,p_time timestamptz,p_objective text,p_metadata jsonb)
returns text language plpgsql set search_path='' set jit=off as $$
declare s network_economy.sources; e network_economy.event_types; actor uuid; window_time timestamptz:=date_trunc('minute',clock_timestamp());
 requests_count bigint; verdict text; objective_key text; previous network_economy.events; day_count integer;
begin
 select * into s from network_economy.sources where destination=p_destination;
 if not found then return 'source_disabled'; end if;
 insert into network_economy.event_windows(destination,minute) values(p_destination,window_time)
 on conflict(destination,minute) do update set requests=network_economy.event_windows.requests+1 returning requests into requests_count;
 if requests_count>s.per_minute then
   update network_economy.event_windows set rejected=rejected+1 where destination=p_destination and minute=window_time;
   return 'rate_limited';
 end if;
 select * into e from network_economy.event_types where code=p_code and destination=p_destination;
 if not s.enabled or not (select enabled from network_economy.settings) or not network_economy.source_ready(p_code)
    or e.code is null then
   verdict:='source_disabled';
 elsif p_version is distinct from 1 or p_event is null or p_event !~ '^[a-zA-Z0-9:._-]{1,180}$'
    or p_match is null or p_match !~ '^[a-zA-Z0-9:._-]{1,100}$' or p_time is null or not isfinite(p_time)
    or p_identity is null or length(p_identity) not between 1 and 200
    or jsonb_typeof(p_metadata) is distinct from 'object' or pg_column_size(p_metadata)>2048
    or (e.multiplicity='objective' and (p_objective is null or p_objective !~ '^[a-zA-Z0-9:._-]{1,100}$'))
    or (e.multiplicity='match' and p_objective is not null)
    or exists(select from jsonb_each(p_metadata) kv where kv.key not in ('mode','category','difficulty','friend_id','role')
        or jsonb_typeof(kv.value)<>'string' or kv.value #>> '{}' !~ '^[a-zA-Z0-9:._-]{1,64}$') then
   verdict:='invalid';
 else
   if s.identity='oidc_subject' and p_identity ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then
     select id into actor from public.profiles where id=p_identity::uuid;
   elsif p_destination='poker' and p_identity ~ '^network:[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then
     select id into actor from public.profiles where id=substring(p_identity from 9)::uuid;
   elsif s.identity='linked' then
     select l.user_id into actor from public.game_links l join public.network_destinations d on d.game_key=l.game_key
      where d.slug=p_destination and l.external_player_id=p_identity;
   end if;
   objective_key:=coalesce(p_objective,'');
   select * into previous from network_economy.events where destination=p_destination and event_id=p_event;
   if previous.event_id is not null then
     verdict:=case when (previous.user_id,previous.code,previous.match_id,previous.objective,previous.occurred_at,previous.metadata)
      is not distinct from (actor,p_code,p_match,objective_key,p_time,p_metadata) then 'duplicate' else 'conflict' end;
   elsif actor is null or p_time<now()-interval '10 minutes' or p_time>now()+interval '30 seconds' then
     verdict:='invalid';
   elsif p_code like '%.friend_match_completed' and not exists(select from public.friendships f
      where f.status='accepted' and ((f.requester=actor and f.addressee::text=p_metadata->>'friend_id') or
          (f.addressee=actor and f.requester::text=p_metadata->>'friend_id'))) then
     verdict:='invalid';
   else
     perform network_economy.lock_member(actor);
     select coalesce(accepted,0) into day_count from network_economy.member_event_days
     where user_id=actor and destination=p_destination and day=(p_time at time zone 'UTC')::date;
     if day_count>=250 then
       verdict:='member_limit';
     else
       insert into network_economy.events(destination,event_id,code,version,match_id,user_id,objective,occurred_at,metadata)
       values(p_destination,p_event,p_code,p_version,p_match,actor,objective_key,p_time,p_metadata) on conflict do nothing;
       if found then
         insert into network_economy.member_event_days values(actor,p_destination,(p_time at time zone 'UTC')::date,1)
         on conflict(user_id,destination,day) do update set accepted=network_economy.member_event_days.accepted+1;
         perform network_economy.rotate(actor,clock_timestamp());
         perform network_economy.progress(actor,p_code,p_time,p_metadata);
         if split_part(p_code,'.',2) in ('match_completed','match_won') then
           perform network_economy.progress(actor,'network.'||split_part(p_code,'.',2),p_time,p_metadata);
         end if;
         verdict:='accepted';
       else
         verdict:='duplicate';
       end if;
     end if;
   end if;
 end if;
 update network_economy.event_windows set accepted=accepted+(verdict='accepted')::int,
  duplicates=duplicates+(verdict='duplicate')::int,rejected=rejected+(verdict not in ('accepted','duplicate'))::int
 where destination=p_destination and minute=window_time;
 return verdict;
end $$;
create or replace function public.network_admin_save_v1(p_kind text,p jsonb,p_reason text)
returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.admin(); target text; m network_economy.missions; key text; value jsonb;
begin
 if length(trim(coalesce(p_reason,''))) not between 3 and 500 or jsonb_typeof(p) is distinct from 'object'
   or pg_column_size(p)>20000 then raise exception 'Supply a reason and valid configuration'; end if;
 case p_kind
 when 'mission' then
   m:=jsonb_populate_record(null::network_economy.missions,p);
   if exists(select from jsonb_each(coalesce(m.conditions,'{}')) c
       where c.key not in ('mode','category','difficulty','role') or jsonb_typeof(c.value)<>'string' or length(c.value::text)>65)
      or exists(select from unnest(coalesce(m.rewards,'{}')) r
        where not exists(select from network_economy.items i where i.product_id=r and i.acquisition='earned' and i.acquisition_class is distinct from 'adventure'
          and (i.acquisition_class is distinct from 'event' or m.category='event')))
      or not exists(select from network_economy.event_types e where e.code=m.event_code and e.destination is not distinct from m.destination)
      or (m.alternate_event is not null and not exists(select from network_economy.event_types e
          where e.code=m.alternate_event and e.destination is not distinct from m.destination))
      or (m.event_code='network.mission_completed' and m.category not in ('weekly','street')) then
     raise exception 'Invalid objective conditions, source or rewards';
   end if;
   if m.state='active' and (not network_economy.source_ready(m.event_code) or
      (m.alternate_event is not null and not network_economy.source_ready(m.alternate_event))
      or (m.category in ('daily','weekly') and exists(select from network_economy.event_types where code=m.event_code and role_dependent)
        and not exists(select from network_economy.event_types where code=m.alternate_event and not role_dependent))) then
     raise exception 'Activation requires verified events and a role-independent path';
   end if;
   insert into network_economy.missions select coalesce(m.id,gen_random_uuid()),m.code,m.name,m.description,m.category,
     m.destination,m.event_code,m.alternate_event,coalesce(m.conditions,'{}'),m.target,m.difficulty,
     coalesce(m.coin,((select difficulty from network_economy.settings)->m.difficulty->>0)::int),
     coalesce(m.xp,((select difficulty from network_economy.settings)->m.difficulty->>1)::int),
     coalesce(m.rewards,'{}'),coalesce(m.min_level,1),coalesce(m.weight,1),coalesce(m.state,'draft'),m.starts_at,m.ends_at,m.exclusive_group
   on conflict(id) do update set code=excluded.code,name=excluded.name,description=excluded.description,category=excluded.category,
     destination=excluded.destination,event_code=excluded.event_code,alternate_event=excluded.alternate_event,conditions=excluded.conditions,
     target=excluded.target,difficulty=excluded.difficulty,coin=excluded.coin,xp=excluded.xp,rewards=excluded.rewards,min_level=excluded.min_level,
     weight=excluded.weight,state=excluded.state,starts_at=excluded.starts_at,ends_at=excluded.ends_at,exclusive_group=excluded.exclusive_group
   returning id::text into target;
 when 'coin_version' then target:=network_economy.save_coin_version(actor,p,p_reason)::text;
 when 'adventure_loot' then
   if p->>'remove'='true' then
     delete from deoen_life.loot_pool where premise_id=p->>'premise_id' and product_id=(p->>'product_id')::uuid;
   else
     if not exists(select from network_economy.items i join network_economy.degen_parts d using(product_id)
       where i.product_id=(p->>'product_id')::uuid and i.acquisition_class='adventure'
         and i.rarity in ('rare','legendary','degen') and not i.placeholder) then
       raise exception 'Select an adventure-exclusive DeØen part in a discovery tier';
     end if;
     insert into deoen_life.loot_pool(premise_id,product_id)
     values(p->>'premise_id',(p->>'product_id')::uuid) on conflict do nothing;
   end if;
   target:=(p->>'premise_id')||':'||(p->>'product_id');
 when 'settings' then
   if p ? 'names' then
     if jsonb_typeof(p->'names')<>'object' then raise exception 'Names must be an object'; end if;
     for key,value in select * from jsonb_each(p->'names') loop
       if not ((select names from network_economy.settings) ? key) or jsonb_typeof(value)<>'string'
          or length(trim(value #>> '{}')) not between 1 and 48 then raise exception 'Invalid display name'; end if;
     end loop;
   end if;
   if p ? 'difficulty' then
     for key,value in select * from jsonb_each(p->'difficulty') loop
       if not ((select difficulty from network_economy.settings) ? key) or jsonb_typeof(value)<>'array'
          or jsonb_array_length(value)<>2 or (value->>0)::int not between 0 and 100000
          or (value->>1)::int not between 0 and 100000 or value->>0 is null or value->>1 is null then
         raise exception 'Invalid reward defaults';
       end if;
     end loop;
   end if;
   update network_economy.settings set
    enabled=coalesce((p->>'enabled')::bool,enabled),event_missions=coalesce((p->>'event_missions')::bool,event_missions),
    daily_slots=coalesce((p->>'daily_slots')::int,daily_slots),weekly_slots=coalesce((p->>'weekly_slots')::int,weekly_slots),
    names=names||coalesce(p->'names','{}'),difficulty=difficulty||coalesce(p->'difficulty','{}'),
    curve_version=coalesce((p->>'curve_version')::int,curve_version);
   target:='settings';
 when 'curve' then
   insert into network_economy.curves select * from jsonb_populate_record(null::network_economy.curves,p) returning version::text into target;
 when 'rank' then
   insert into network_economy.ranks select * from jsonb_populate_record(null::network_economy.ranks,p)
   on conflict(min_level) do update set name=excluded.name,icon=excluded.icon,color=excluded.color returning min_level::text into target;
 when 'milestone' then
   if not exists(select from network_economy.items where product_id=(p->>'product_id')::uuid and acquisition='earned'
     and (acquisition_class is null or acquisition_class='achievement')) then
     raise exception 'Milestones require earned-only items';
   end if;
   if p->>'remove'='true' then
     delete from network_economy.milestones where level=(p->>'level')::int and product_id=(p->>'product_id')::uuid;
   else
     insert into network_economy.milestones values((p->>'level')::int,(p->>'product_id')::uuid) on conflict do nothing;
   end if;
   target:=p->>'product_id';
 when 'rarity' then
   insert into network_economy.rarities select * from jsonb_populate_record(null::network_economy.rarities,p)
   on conflict(id) do update set name=excluded.name,color=excluded.color,recommended_min=excluded.recommended_min,
     recommended_max=excluded.recommended_max returning id into target;
 when 'price' then
   insert into network_economy.prices select * from jsonb_populate_record(null::network_economy.prices,p)
   on conflict(category,rarity) do update set price=excluded.price returning category||':'||rarity into target;
 when 'collection' then
   insert into network_economy.collections select * from jsonb_populate_record(null::network_economy.collections,p)
   on conflict(id) do update set name=excluded.name returning id into target;
 when 'item' then target:=network_economy.save_item(p);
 when 'transaction_review' then
   if not exists(select from public.wallet_ledger l join public.game_wallets w on w.id=l.wallet_id
     where l.id=(p->>'entry')::uuid and w.game_key is null) then raise exception 'Unknown CØIN entry'; end if;
   insert into network_economy.transaction_reviews values((p->>'entry')::uuid,p->>'status',p_reason,actor,now())
   on conflict(entry) do update set status=excluded.status,reason=excluded.reason,reviewed_by=actor,reviewed_at=now()
   returning entry::text into target;
 when 'source' then
   if p->>'identity'='oidc_subject' and p->>'destination'<>'killer-among-us' then
     raise exception 'Use the verified destination account link';
   end if;
   if not exists(select from public.user_roles where user_id=actor and role='superadmin') then raise exception 'Superadministrator access required'; end if;
   insert into network_economy.sources select * from jsonb_populate_record(null::network_economy.sources,p)
   on conflict(destination) do update set enabled=excluded.enabled,per_minute=excluded.per_minute
   returning destination into target;
 when 'event' then
   if not exists(select from public.user_roles where user_id=actor and role='superadmin') then raise exception 'Superadministrator access required'; end if;
   if p->>'destination' is null then raise exception 'System events are managed centrally'; end if;
   insert into network_economy.event_types select * from jsonb_populate_record(null::network_economy.event_types,p)
   on conflict(code) do update set verified=excluded.verified,role_dependent=excluded.role_dependent returning code into target;
 else raise exception 'Unknown control';
 end case;
 insert into public.audit_log(actor,action,target_type,target_id,metadata)
 values(actor,'economy.config_saved',p_kind,target,jsonb_build_object('reason',p_reason,'configuration',p));
 return target;
end $$;
create function network_economy.save_coin_version(p_actor uuid,p jsonb,p_reason text) returns integer
language plpgsql set search_path='' as $$
declare cfg network_economy.coin_versions; current_version integer;
begin
 lock table network_economy.coin_versions in share row exclusive mode;
 current_version:=(network_economy.coin_config()).version;
 if (p->>'version')::int is distinct from current_version then
   raise exception 'Configuration changed. Reload before saving.';
 end if;
 cfg:=jsonb_populate_record(network_economy.coin_config(),p);
 insert into network_economy.coin_versions(reason,actor,mission_coin,adventure_min,adventure_max,
   rare_units,legendary_units,degen_units,min_players,d_buy_in,a_buy_in,o_buy_in,d_price,a_price,o_price,folded_enabled)
 values(p_reason,p_actor,cfg.mission_coin,cfg.adventure_min,cfg.adventure_max,cfg.rare_units,cfg.legendary_units,cfg.degen_units,
   cfg.min_players,cfg.d_buy_in,cfg.a_buy_in,cfg.o_buy_in,cfg.d_price,cfg.a_price,cfg.o_price,cfg.folded_enabled)
 returning version into current_version;
 return current_version;
end $$;

create table network_economy.folded_tables (
 id uuid primary key default gen_random_uuid(),
 match_id text not null unique check (match_id ~ '^[A-Za-z0-9:._-]{1,100}$'),
 tier text not null check (tier in ('d','a','o')),
 version integer not null references network_economy.coin_versions,
 buy_in integer not null check (buy_in>0),
 min_players integer not null check (min_players between 3 and 8),
 status text not null default 'open' check (status in ('open','started','settled','cancelled')),
 created_at timestamptz not null default clock_timestamp(),
 deadline timestamptz not null default clock_timestamp()+interval '30 minutes',
 finalized_at timestamptz,
 check ((status in ('settled','cancelled'))=(finalized_at is not null))
);
create table network_economy.folded_seats (
 table_id uuid references network_economy.folded_tables,
 user_id uuid references public.profiles,
 identity text not null check (length(identity) between 1 and 200),
 debit uuid not null unique references public.wallet_ledger,
 refund uuid unique references public.wallet_ledger,
 payout uuid unique references public.wallet_ledger,
 place integer check (place between 1 and 8),
 forfeited boolean not null default false,
 primary key(table_id,user_id),
 unique(table_id,identity),
 unique(table_id,place),
 check (refund is null or (place is null and payout is null)),
 check (payout is null or place between 1 and 3)
);
create index network_folded_seats_member on network_economy.folded_seats(user_id,table_id);
create table network_economy.folded_commands (
 request uuid primary key,
 table_id uuid not null references network_economy.folded_tables,
 payload jsonb not null,
 receipt jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
create table network_economy.folded_flags (
 table_id uuid references network_economy.folded_tables,
 flag text,
 created_at timestamptz not null default clock_timestamp(),
 primary key(table_id,flag)
);

-- Largest remainder, with rank order breaking equal remainders.
create function network_economy.folded_payouts(p_pot bigint)
returns table(place integer,amount bigint) language sql immutable strict set search_path='' as $$
 with shares as (select n, p_pot*weight/8 base, p_pot*weight%8 remainder
    from (values (1,5),(2,2),(3,1)) ranks(n,weight))
 select n,base+(row_number() over(order by remainder desc,n)<=p_pot-sum(base) over())::int
 from shares order by n
$$;

create function network_economy.folded_receipt(p_id uuid) returns jsonb
language sql stable set search_path='' as $$
 select to_jsonb(t)||jsonb_build_object(
   'funded',count(s.user_id) filter(where s.refund is null),
   'pot',t.buy_in*count(s.user_id) filter(where s.refund is null),
   'placements',coalesce(jsonb_agg(jsonb_build_object('player',s.identity,'place',s.place,'coin',coalesce(l.delta,0))
     order by s.place) filter(where s.place is not null),'[]'))
 from network_economy.folded_tables t
 left join network_economy.folded_seats s on s.table_id=t.id
 left join public.wallet_ledger l on l.id=s.payout
 where t.id=p_id group by t.id
$$;

create function network_economy.folded_refund(p_table uuid,p_user uuid) returns void
language plpgsql set search_path='' as $$
declare seat record; entry uuid;
begin
 for seat in select s.*,t.buy_in from network_economy.folded_seats s
   join network_economy.folded_tables t on t.id=s.table_id
   where s.table_id=p_table and s.refund is null and (p_user is null or s.user_id=p_user) order by s.user_id
 loop
   entry:=network_economy.coin(seat.user_id,seat.buy_in,'folded-refund',p_table,'FØLDED buy-in refund',seat.debit);
   update network_economy.folded_seats set refund=entry where table_id=p_table and user_id=seat.user_id;
 end loop;
end $$;

create function network_economy.folded_command(p jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare cfg network_economy.coin_versions:=network_economy.coin_config();
 cmd text:=p->>'action'; match_key text:=p->>'match'; req uuid:=(p->>'request')::uuid; identity_key text:=p->>'player';
 t network_economy.folded_tables; prior network_economy.folded_commands; result jsonb;
 actor uuid; entry uuid; funded integer; seat record;
begin
 if req is null or match_key is null or match_key !~ '^[A-Za-z0-9:._-]{1,100}$'
   or cmd is null or cmd not in ('open','reserve','withdraw','start','forfeit','settle','cancel')
   or pg_column_size(p)>4096 then raise exception 'Invalid table command'; end if;
 perform pg_advisory_xact_lock(hashtextextended('folded-request:'||req::text,0));
 select * into prior from network_economy.folded_commands where request=req;
 if found then
   if prior.payload<>p then raise exception 'Table request already used'; end if;
   if cmd='reserve' and exists(select from network_economy.folded_seats s
     where s.table_id=prior.table_id and s.identity=identity_key and s.refund is not null) then
     raise exception 'Seat already refunded';
   end if;
   return prior.receipt;
 end if;
 if cmd in ('open','reserve','start') then
   perform network_economy.require_enabled();
   if not cfg.folded_enabled or not exists(select from network_economy.sources where destination='poker' and enabled)
     then raise exception 'CØIN tables unavailable'; end if;
 end if;
 if cmd='open' then
   insert into network_economy.folded_tables(match_id,tier,version,buy_in,min_players)
   values(match_key,p->>'tier',cfg.version,case p->>'tier'
     when 'd' then cfg.d_buy_in when 'a' then cfg.a_buy_in when 'o' then cfg.o_buy_in end,cfg.min_players)
   on conflict(match_id) do nothing;
 end if;
 select * into t from network_economy.folded_tables where match_id=match_key for update;
 if not found then raise exception 'Unknown CØIN table'; end if;
 if cmd in ('reserve','withdraw','forfeit') then
   if identity_key ~ '^network:[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then
     select id into actor from public.profiles where id=substring(identity_key from 9)::uuid;
   else
     actor:=network_economy.resolve_member('poker',identity_key);
   end if;
   -- Permit the original seat to be withdrawn or forfeited after an adapter pause or unlink.
   if cmd in ('withdraw','forfeit') then
     select user_id into actor from network_economy.folded_seats where table_id=t.id and identity=identity_key;
   end if;
   if actor is null then raise exception 'Verified FØLDED player required'; end if;
 end if;
 select count(*) into funded from network_economy.folded_seats where table_id=t.id and refund is null;
 case cmd
 when 'open' then
   if t.tier is distinct from p->>'tier' then raise exception 'Table tier already fixed'; end if;
 when 'reserve' then
   if t.status<>'open' or clock_timestamp()>=t.deadline then raise exception 'Table funding is closed'; end if;
   if (p->>'quote')::integer is distinct from t.buy_in then raise exception 'Buy-in changed'; end if;
   if exists(select from network_economy.folded_seats where table_id=t.id and user_id=actor and refund is not null)
     then raise exception 'Seat already refunded'; end if;
   if not exists(select from network_economy.folded_seats where table_id=t.id and user_id=actor) then
     if funded>=8 then raise exception 'Table is full'; end if;
     perform network_economy.lock_member(actor);
     if exists(select from network_economy.folded_seats s join network_economy.folded_tables g on g.id=s.table_id
       where s.user_id=actor and s.refund is null and g.status in ('open','started'))
       then raise exception 'Player already funds a CØIN table'; end if;
     entry:=network_economy.coin(actor,-t.buy_in,'folded-buy-in',t.id,'FØLDED buy-in reservation');
     insert into network_economy.folded_seats(table_id,user_id,identity,debit) values(t.id,actor,identity_key,entry);
   end if;
 when 'withdraw' then
   if t.status<>'open' then raise exception 'Table has already started or closed'; end if;
   perform network_economy.folded_refund(t.id,actor);
 when 'start' then
   if jsonb_typeof(p->'players') is distinct from 'array' then raise exception 'Verified roster required'; end if;
   if jsonb_array_length(p->'players')<>funded or
     not (p->'players' @> coalesce((select jsonb_agg(identity) from network_economy.folded_seats
       where table_id=t.id and refund is null),'[]')) then raise exception 'Verified roster does not match funded seats'; end if;
   if t.status='open' and funded>=t.min_players and clock_timestamp()<t.deadline then
     update network_economy.folded_tables set status='started',deadline=clock_timestamp()+interval '6 hours' where id=t.id;
   elsif t.status<>'started' then raise exception 'Table cannot start'; end if;
 when 'forfeit' then
   if t.status<>'started' then raise exception 'Table has not started'; end if;
   update network_economy.folded_seats set forfeited=true where table_id=t.id and user_id=actor and refund is null;
   if not found then raise exception 'Player has no funded seat'; end if;
   insert into network_economy.folded_flags(table_id,flag) values(t.id,'forfeit') on conflict do nothing;
 when 'cancel' then
   if t.status='settled' then raise exception 'Table is already settled'; end if;
   if t.status='started' then
     insert into network_economy.folded_flags(table_id,flag) values(t.id,'started-table-cancelled') on conflict do nothing;
   end if;
   perform network_economy.folded_refund(t.id,null);
   update network_economy.folded_tables set status='cancelled',finalized_at=clock_timestamp()
     where id=t.id and status<>'cancelled';
 when 'settle' then
   if t.status<>'started' or clock_timestamp()>=t.deadline then raise exception 'Table cannot settle'; end if;
   if jsonb_typeof(p->'placements') is distinct from 'array' then raise exception 'Verified placements required'; end if;
   if jsonb_array_length(p->'placements')<>funded or funded<t.min_players or
      (select count(distinct value) from jsonb_array_elements_text(p->'placements'))<>funded or exists(
        select from jsonb_array_elements_text(p->'placements') with ordinality as r(player,rank)
        left join network_economy.folded_seats s on s.table_id=t.id and s.identity=r.player and s.refund is null
        where s.user_id is null or (r.rank<=3 and s.forfeited)
      ) then raise exception 'Placements must rank all funded players and exclude forfeits from prizes'; end if;
   for seat in
     select s.user_id,r.rank,pay.amount from jsonb_array_elements_text(p->'placements') with ordinality r(player,rank)
     join network_economy.folded_seats s on s.table_id=t.id and s.identity=r.player
     left join network_economy.folded_payouts(t.buy_in::bigint*funded) pay on pay.place=r.rank
     order by s.user_id
   loop
     entry:=network_economy.coin(seat.user_id,coalesce(seat.amount,0),'folded-payout',t.id,'FØLDED table prize');
     update network_economy.folded_seats set place=seat.rank,payout=entry where table_id=t.id and user_id=seat.user_id;
   end loop;
   update network_economy.folded_tables set status='settled',finalized_at=clock_timestamp() where id=t.id;
   -- Flag repeated winner/opponent pairings for review. A flag does not debit funds.
   if exists (
     select old_seat.user_id from network_economy.folded_seats winner
     join network_economy.folded_seats old_win on old_win.user_id=winner.user_id and old_win.place=1
     join network_economy.folded_tables old_table on old_table.id=old_win.table_id and old_table.finalized_at>=now()-interval '1 day'
     join network_economy.folded_seats old_seat on old_seat.table_id=old_win.table_id and old_seat.place>1
     join network_economy.folded_seats rival on rival.table_id=t.id and rival.user_id=old_seat.user_id and rival.place>1
     where winner.table_id=t.id and winner.place=1 group by old_seat.user_id having count(*)>=3
   ) then insert into network_economy.folded_flags(table_id,flag) values(t.id,'repeat-winner-opponent') on conflict do nothing; end if;
 end case;
 result:=network_economy.folded_receipt(t.id);
 insert into network_economy.folded_commands(request,table_id,payload,receipt) values(req,t.id,p,result);
 return result;
end $$;

create function public.network_folded_command_v1(p jsonb) returns jsonb
language sql security definer set search_path='' as $$
 select network_economy.folded_command(p)
$$;

create function public.network_folded_expire_v1(p_table uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); t network_economy.folded_tables;
begin
 select * into t from network_economy.folded_tables where id=p_table for update;
 if not found or not exists(select from network_economy.folded_seats where table_id=p_table and user_id=actor)
   then raise exception 'CØIN table unavailable'; end if;
 if t.status in ('open','started') then
   if clock_timestamp()<t.deadline then raise exception 'Table has not expired'; end if;
   perform network_economy.folded_refund(t.id,null);
   update network_economy.folded_tables set status='cancelled',finalized_at=clock_timestamp() where id=t.id;
   insert into network_economy.folded_flags(table_id,flag) values(t.id,'expired') on conflict do nothing;
 end if;
 return network_economy.folded_receipt(t.id)-'placements';
end $$;

revoke all on function public.network_folded_command_v1(jsonb),public.network_folded_expire_v1(uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.network_folded_command_v1(jsonb) to service_role;
grant execute on function public.network_folded_expire_v1(uuid) to authenticated;
revoke all on all functions in schema network_economy from public,anon,authenticated;

create function network_economy.coin_analytics() returns jsonb
language sql stable set search_path='' as $$
 with flows as (
   select l.*, (l.created_at at time zone 'UTC')::date as day
   from public.wallet_ledger l join public.game_wallets w on w.id=l.wallet_id where w.game_key is null
 ), daily as (
   select day,coalesce(sum(delta) filter(where delta>0 and source is distinct from 'legacy-opening'
     and coalesce(source,'') not like 'folded-%'),0) as generated,
     coalesce(-sum(delta) filter(where delta<0 and source is distinct from 'legacy-opening'
     and coalesce(source,'') not like 'folded-%'),0) as spent
   from flows where day>=(now() at time zone 'UTC')::date-30 group by day
 ), games as (
   select t.id,t.status,
     coalesce(sum(-d.delta),0) as funded,
     coalesce(sum(r.delta),0) as refunds,
     coalesce(sum(p.delta),0) as prizes
   from network_economy.folded_tables t left join network_economy.folded_seats s on s.table_id=t.id
   left join public.wallet_ledger d on d.id=s.debit
   left join public.wallet_ledger r on r.id=s.refund
   left join public.wallet_ledger p on p.id=s.payout group by t.id
 ), arcade as (
   select count(*) filter(where ready_at<=now()) eligible,count(*) filter(where claimed_at is not null) completed
   from deoen_life.adventures
 ), liability as (
   select coalesce(sum(funded-refunds) filter(where status in ('open','started')),0) as reserved from games
 )
 select jsonb_build_object(
   'issued',coalesce((select sum(delta) from flows where delta>0 and coalesce(source,'') not like 'folded-%'
     and source is distinct from 'legacy-opening'),0),
   'spent',coalesce((select -sum(delta) from flows where delta<0 and coalesce(source,'') not like 'folded-%'
     and source is distinct from 'legacy-opening'),0),
   'circulation',(select coalesce(sum(balance),0) from public.game_wallets where game_key is null)+liability.reserved,
   'reserved_coin',liability.reserved,
   'daily_coin',coalesce((select jsonb_agg(to_jsonb(d) order by day desc) from daily d),'[]'),
   'adventures_eligible',arcade.eligible,'adventures_completed',arcade.completed,
   'adventure_completion_pct',coalesce(round(arcade.completed*100.0/nullif(arcade.eligible,0),2),0),
   'cosmetic_discovery_pct',coalesce(round((select count(*) from deoen_life.settlements where product_id is not null)
     *100.0/nullif(arcade.completed,0),9),0),
   'discoveries_by_rarity',coalesce((select jsonb_object_agg(rarity,n) from (
     select rarity,count(*) n from deoen_life.discoveries group by rarity
   ) q),'{}'),
   'cosmetic_purchases_24h',(select count(*) from public.shop_purchases where request_id is not null and created_at>=now()-interval '1 day'),
   'table_settlements',(select count(*) from games where status='settled'),
   'table_refunds',coalesce((select sum(refunds) from games),0),
   'table_prizes',coalesce((select sum(prizes) from games),0),
   'table_mismatches',(select count(*) from games
     where (status='settled' and funded<>refunds+prizes) or (status='cancelled' and funded<>refunds)),
   'table_flags',coalesce((select jsonb_agg(to_jsonb(f)) from (
      select f.*,t.match_id from network_economy.folded_flags f join network_economy.folded_tables t on t.id=f.table_id
      order by f.created_at desc limit 100
   ) f),'[]')
 ) from arcade cross join liability
$$;

create function network_economy.coin_terms() returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('version',version,'available',folded_enabled
   and (select enabled from network_economy.settings)
   and exists(select from network_economy.sources where destination='poker' and enabled),
   'buy_ins',jsonb_build_object('d',d_buy_in,'a',a_buy_in,'o',o_buy_in),
   'min_players',min_players,'max_players',8)
 from network_economy.coin_config()
$$;

create function public.network_folded_terms_v1() returns jsonb
language sql stable security definer set search_path='' as $$
 select network_economy.coin_terms()
$$;

revoke all on function public.network_folded_terms_v1() from public,anon,authenticated,service_role;
grant execute on function public.network_folded_terms_v1() to service_role;
alter table network_economy.coin_versions enable row level security;
alter table network_economy.mission_clocks enable row level security;
alter table network_economy.folded_tables enable row level security;
alter table network_economy.folded_seats enable row level security;
alter table network_economy.folded_commands enable row level security;
alter table network_economy.folded_flags enable row level security;

create or replace function public.network_admin_read_v1(p_player text default '')
returns jsonb language plpgsql stable security definer set search_path='' set jit=off as $$
declare actor uuid:=network_economy.admin(); member_id uuid;
begin
 select id into member_id from public.profiles where player_id=upper(p_player);
 return jsonb_build_object(
   'coin_versions',coalesce((select jsonb_agg(to_jsonb(v) order by version desc) from network_economy.coin_versions v),'[]'),
   'adventure_loot',network_economy.relation_rows('deoen_life.loot_pool'),
   'settings',(select to_jsonb(s) from network_economy.settings s),
   'missions',network_economy.relation_rows('network_economy.missions'),
   'sources',network_economy.relation_rows('network_economy.sources'),
   'events',network_economy.relation_rows('network_economy.event_types'),
   'curves',network_economy.relation_rows('network_economy.curves'),
   'ranks',network_economy.relation_rows('network_economy.ranks'),
   'rarities',network_economy.relation_rows('network_economy.rarities'),
   'prices',network_economy.relation_rows('network_economy.prices'),
   'collections',network_economy.relation_rows('network_economy.collections'),
   'milestones',network_economy.relation_rows('network_economy.milestones'),
   'transaction_reviews',network_economy.relation_rows('network_economy.transaction_reviews'),
   'items',coalesce((select jsonb_agg(to_jsonb(i)||jsonb_build_object('name',p.name,'sku',p.sku,'description',p.description,
     'games',array(select destination from network_economy.compatibility where product_id=p.id),
     'members',array(select member from network_economy.bundle_members where bundle=p.id)))
     from network_economy.items i join public.shop_products p on p.id=i.product_id),'[]'),
   'account',case when member_id is not null then jsonb_build_object(
     'balance',coalesce((select balance from public.game_wallets where user_id=member_id and game_key is null),0),
     'rep',network_economy.rep(member_id)) end,
   'transactions',coalesce((select jsonb_agg(to_jsonb(q)) from (
     select l.id,w.user_id,p.player_id,l.delta,l.reason,l.source,l.reference_id,l.created_at
     from public.wallet_ledger l join public.game_wallets w on w.id=l.wallet_id join public.profiles p on p.id=w.user_id
     where w.game_key is null and (p_player='' or w.user_id=member_id)
     order by l.created_at desc limit 100) q),'[]'),
   'analytics',(
     with balances as (
       select p.id,coalesce(w.balance,0) as balance from public.profiles p left join public.game_wallets w on w.user_id=p.id and w.game_key is null
     ), levels as (
       select (network_economy.rep(id)->>'level')::int as level,coalesce(x.total,0) as xp
       from balances b left join network_economy.xp x on x.user_id=b.id
     ), entries as (
       select l.*,w.user_id from public.wallet_ledger l join public.game_wallets w on w.id=l.wallet_id where w.game_key is null
     ), purchases as (
       select p.*,i.rarity from public.shop_purchases p join network_economy.items i on i.product_id=p.product_id where p.request_id is not null
     )
     select jsonb_build_object(
       'issued',coalesce((select sum(delta) from entries where delta>0),0),
       'spent',coalesce((select -sum(delta) from entries where source='purchase'),0),
       'circulation',coalesce((select sum(balance) from balances),0),
       'average_balance',coalesce((select round(avg(balance),2) from balances),0),
       'median_balance',coalesce((select percentile_cont(.5) within group(order by balance) from balances),0),
       'reconciliation',coalesce((select sum(balance) from balances),0)-coalesce((select sum(delta) from entries),0),
       'wallet_mismatches',(select count(*) from balances b left join (
         select user_id,sum(delta) as subtotal from entries group by user_id
       ) e on e.user_id=b.id where b.balance<>coalesce(e.subtotal,0)),
       'flagged_transactions',(select count(*) from network_economy.transaction_reviews where status='flagged'),
       'assigned',(select count(*) from network_economy.assignments),
       'completed',(select count(*) from network_economy.assignments where completed_at is not null),
       'claimed',(select count(*) from network_economy.assignments where claimed_at is not null),
       'average_mission_coin',coalesce((select round(sum(delta)/nullif(count(distinct user_id),0),2) from entries where source='mission'),0),
       'currency_flow',coalesce((select jsonb_object_agg(source,total) from (select source,sum(delta) total from entries group by source) q),'{}'),
       'median_days_to_rarity',coalesce((select jsonb_object_agg(rarity,days) from (
         select p.rarity,round((percentile_cont(.5) within group(order by extract(epoch from (p.created_at-first.assigned_at))/86400))::numeric,2) days
         from purchases p join (
           select user_id,min(assigned_at) assigned_at from network_economy.assignments group by user_id
         ) first on first.user_id=p.user_id and first.assigned_at<=p.created_at
         group by p.rarity
       ) q),'{}'),
       'purchases_by_rarity',coalesce((select jsonb_object_agg(rarity,total) from (select rarity,count(*) total from purchases group by rarity) q),'{}'),
       'purchases_by_game',coalesce((select jsonb_object_agg(game,total) from (
          select coalesce(c.destination,'network') game,count(*) total from purchases p
          left join network_economy.compatibility c on c.product_id=p.product_id group by c.destination) q),'{}'),
       'levels',coalesce((select jsonb_object_agg(level,total) from (select level,count(*) total from levels group by level) q),'{}'),
       'xp_distribution',coalesce((select jsonb_object_agg(band,total) from (
          select (xp/5000)*5000 band,count(*) total from levels group by 1) q),'{}'),
       'failed_events_24h',coalesce((select sum(rejected) from network_economy.event_windows where minute>now()-interval '24 hours'),0),
       'duplicate_events_24h',coalesce((select sum(duplicates) from network_economy.event_windows where minute>now()-interval '24 hours'),0),
       'event_review',coalesce((select jsonb_agg(to_jsonb(q)) from (
          select destination,minute,requests,accepted,duplicates,rejected from network_economy.event_windows
           where minute>now()-interval '24 hours' and (rejected>0 or duplicates>0) order by minute desc limit 50) q),'[]')
     ) || network_economy.coin_analytics()
   )
 );
end $$;
create or replace function public.network_admin_adjust_v1(p_request uuid,p_player text,p_kind text,p_amount integer,p_ref uuid,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.admin(); member_id uuid; prior network_economy.adjustments;
 entry public.wallet_ledger; result uuid:=p_request;
begin
 if p_request is null or length(trim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'An adjustment ID and reason are required'; end if;
 select id into strict member_id from public.profiles where player_id=upper(p_player);
 perform network_economy.lock_member(member_id);
 select * into prior from network_economy.adjustments where id=p_request;
 if found then
   if (prior.actor,prior.user_id,prior.kind,prior.amount,prior.reference,prior.reason)
      is distinct from (actor,member_id,p_kind,p_amount,p_ref,p_reason) then raise exception 'Adjustment ID already used'; end if;
   return p_request;
 end if;
 if p_kind in ('coin','xp') and (p_amount is null or p_amount=0 or p_amount not between -1000000 and 1000000) then
   raise exception 'Invalid adjustment amount';
 end if;
 case p_kind
 when 'coin' then perform network_economy.coin(member_id,p_amount,'adjustment',p_request,p_reason);
 when 'xp' then perform network_economy.add_xp(member_id,p_amount,'adjustment',p_request,p_reason);
 when 'cosmetic' then
   if not exists(select from network_economy.items where product_id=p_ref
       and coalesce(acquisition_class,'achievement') not in ('event','adventure')) then raise exception 'Eligible cosmetic ID required'; end if;
   perform network_economy.grant_item(member_id,p_ref,'adjustment',p_request);
 when 'reversal' then
   select l.* into strict entry from public.wallet_ledger l join public.game_wallets w on w.id=l.wallet_id
    where l.id=p_ref and w.user_id=member_id and w.game_key is null and l.reversal_of is null;
   if coalesce(entry.source,'') like 'folded-%' then raise exception 'Use the FØLDED refund workflow'; end if;
   perform network_economy.coin(member_id,-entry.delta,'reversal',p_request,p_reason,entry.id);
 else raise exception 'Invalid adjustment type';
 end case;
 insert into network_economy.adjustments values(p_request,member_id,actor,p_kind,p_amount,p_ref,p_reason,now());
 insert into public.audit_log(actor,action,target_type,target_id,metadata)
 values(actor,'economy.'||p_kind,'profile',member_id::text,jsonb_build_object('request',p_request,'amount',p_amount,'reference',p_ref,'reason',p_reason));
 return result;
end $$;
revoke all on all functions in schema network_economy from public,anon,authenticated;
