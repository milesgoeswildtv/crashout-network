-- The existing wallet, ledger, product, purchase and ownership tables remain authoritative.
create schema network_economy;
revoke all on schema network_economy from public, anon, authenticated;

create table network_economy.settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  event_missions boolean not null default false,
  daily_slots integer not null default 3 check (daily_slots between 1 and 6),
  weekly_slots integer not null default 1 check (weekly_slots between 1 and 3),
  names jsonb not null check (jsonb_typeof(names) = 'object'),
  difficulty jsonb not null check (jsonb_typeof(difficulty) = 'object')
);
insert into network_economy.settings(names,difficulty) values (
  '{"coin":"CØIN","xp":"XP","rep":"REP","missions":"THE RAP SHEET","ranks":"REP RANKS","street":"STREET CRED","stash":"THE STASH","market":"THE BLACK MARKET","symbol":"Ø"}',
  '{"very_easy":[50,75],"easy":[75,100],"standard":[100,150],"challenging":[150,225],"difficult":[200,300],"weekly":[350,500],"major":[500,750]}'
);
create table network_economy.curves (
  version integer primary key check (version > 0),
  base integer not null check (base between 1 and 1000000),
  step integer not null check (step between 0 and 1000000),
  cap integer not null check (cap between 1 and 50)
);
insert into network_economy.curves values (1,500,25,50);
alter table network_economy.settings add column curve_version integer not null default 1 references network_economy.curves;
create table network_economy.ranks (
  min_level integer primary key check (min_level between 1 and 50),
  name text not null check (length(trim(name)) between 1 and 64),
  icon text not null default 'shield' check (icon ~ '^[a-z0-9_-]{1,32}$'),
  color text not null default '#A9B697' check (color ~ '^#[0-9a-fA-F]{6}$')
);
insert into network_economy.ranks(min_level,name) values
 (1,'LURKER'),(5,'REGULAR'),(10,'BAD INFLUENCE'),(15,'LIABILITY'),(20,'PUBLIC NUISANCE'),
 (25,'MENACE'),(30,'REPEAT OFFENDER'),(35,'MOST WANTED'),(40,'INFAMØUS'),(45,'UNHINGED'),(50,'CERTIFIED DEGEN');
create table network_economy.rarities (
 id text primary key check (id in ('common','rare','legendary','degen')),
 name text not null check (length(trim(name)) between 1 and 64),
 color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
 recommended_min integer not null check (recommended_min>0),
 recommended_max integer not null check (recommended_max>=recommended_min)
);
insert into network_economy.rarities values
 ('common','CØMMØN','#37B66A',500,900),('rare','RARE','#388BFF',1300,1800),
 ('legendary','LEGENDARY','#F59E36',4500,6000),('degen','DEGEN','#EF3448',10000,15000);
create table network_economy.prices (
 category text not null,
 rarity text not null references network_economy.rarities,
 price integer not null check (price between 1 and 10000000),
 primary key(category,rarity)
);
insert into network_economy.prices
select s.category,r.rarity,r.price from (values
 ('avatar',500,1300,4500,10000),('banner',500,1300,4500,10000),
 ('profile-border',600,1400,5000,11000),('overlay',750,1500,5000,12000),
 ('weapon-skin',750,1600,5500,12500),('character-skin',900,1800,6000,15000),
 ('map-theme',900,1800,6000,15000)
) s(category,c,r,l,d)
cross join lateral (values ('common',s.c),('rare',s.r),('legendary',s.l),('degen',s.d)) r(rarity,price);

alter table public.game_wallets alter column game_key drop not null;
alter table public.game_wallets add constraint network_wallet_scope check (game_key is not null or currency_code='COIN');
revoke all on public.game_wallets,public.wallet_ledger from public,anon,authenticated;
grant select on public.game_wallets,public.wallet_ledger to authenticated;
create unique index network_coin_wallet_owner on public.game_wallets(user_id) where game_key is null;
alter table public.wallet_ledger add column source text, add column reference_id uuid,
  add column reversal_of uuid unique references public.wallet_ledger(id);
create index wallet_ledger_history_idx on public.wallet_ledger(wallet_id,created_at desc,id);
alter table public.shop_products alter column game_key drop not null;
alter table public.shop_products add constraint network_product_scope check (game_key is not null or currency_code='COIN');
create unique index network_product_sku on public.shop_products(sku) where game_key is null;
alter table public.player_inventory alter column game_key drop not null;
alter table public.shop_purchases alter column game_key drop not null;
alter table public.shop_purchases add column request_id uuid;
create unique index network_purchase_request on public.shop_purchases(user_id,request_id) where request_id is not null;

create table network_economy.collections (
 id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,47}$'), name text not null check (length(trim(name)) between 1 and 80)
);
create table network_economy.items (
 product_id uuid primary key references public.shop_products,
 rarity text not null references network_economy.rarities,
 category text not null check (category ~ '^[a-z][a-z0-9-]{1,47}$'),
 acquisition text not null check (acquisition in ('market','earned')),
 collection_id text references network_economy.collections,
 price_override integer check (price_override between 1 and 10000000),
 asset text check (asset ~ '^(https://[^[:space:]]+|/assets/[a-zA-Z0-9/_.-]+)$'),
 preview text check (preview ~ '^(https://[^[:space:]]+|/assets/[a-zA-Z0-9/_.-]+)$'),
 placeholder boolean not null default false,
 featured boolean not null default false,
 published boolean not null default false,
 available_from timestamptz,
 available_until timestamptz,
 prerequisite uuid references network_economy.items(product_id),
 check (available_until is null or available_from is null or available_from<available_until),
 check (not (placeholder and acquisition='market' and published))
);
create table network_economy.compatibility (
 product_id uuid references network_economy.items on delete cascade,
 destination text references public.network_destinations,
 primary key(product_id,destination)
);
create table network_economy.bundle_members (
 bundle uuid references network_economy.items, member uuid references network_economy.items,
 primary key(bundle,member), check (bundle<>member)
);
create table network_economy.equipped (
 user_id uuid references public.profiles on delete cascade,
 context text not null, category text not null,
 product_id uuid not null references network_economy.items,
 primary key(user_id,context,category),
 foreign key(user_id,product_id) references public.player_inventory(user_id,product_id) on delete cascade
);
create table network_economy.xp (
 user_id uuid primary key references public.profiles on delete cascade,
 total bigint not null default 0 check (total>=0)
);
create table network_economy.xp_ledger (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles on delete cascade,
 delta bigint not null check (delta<>0),
 source text not null, reference_id uuid not null, reason text not null,
 created_at timestamptz not null default now(),
 unique(user_id,source,reference_id)
);
create table network_economy.milestones (
 level integer not null check (level between 1 and 50),
 product_id uuid references network_economy.items,
 primary key(level,product_id)
);
create table network_economy.milestone_grants (
 user_id uuid references public.profiles on delete cascade,
 level integer not null,
 product_id uuid references network_economy.items,
 granted_at timestamptz not null default now(),
 primary key(user_id,level,product_id)
);

create function network_economy.member() returns uuid language plpgsql stable set search_path='' as $$
begin
 if not coalesce(public.data_api_token_audience_allowed(),false) or auth.uid() is null
    or not exists(select 1 from public.profiles where id=auth.uid()) then
   raise exception 'Sign in with a NetwØrk account' using errcode='42501';
 end if;
 return auth.uid();
end $$;
create function network_economy.lock_member(p_user uuid) returns void language sql set search_path='' as $$
 select pg_advisory_xact_lock(hashtextextended('network-economy:'||p_user::text,0))
$$;
create function network_economy.require_enabled() returns void language plpgsql stable set search_path='' as $$
begin
 if not (select enabled from network_economy.settings) then raise exception 'Economy is unavailable'; end if;
end $$;
create function network_economy.coin(p_user uuid,p_delta bigint,p_source text,p_ref uuid,p_reason text,p_reversal uuid default null)
returns uuid language plpgsql set search_path='' as $$
declare wallet uuid; entry uuid; key text := 'network:'||p_user||':'||p_source||':'||p_ref;
begin
 if p_delta=0 then return null; end if;
 perform network_economy.lock_member(p_user);
 select id into entry from public.wallet_ledger where idempotency_key=key;
 if found then return entry; end if;
 insert into public.game_wallets(user_id,game_key,currency_code) values(p_user,null,'COIN')
 on conflict(user_id) where game_key is null do nothing;
 update public.game_wallets set balance=balance+p_delta
 where user_id=p_user and game_key is null and balance+p_delta>=0 returning id into wallet;
 if not found then raise exception 'Insufficient CØIN' using errcode='P0001'; end if;
 insert into public.wallet_ledger(wallet_id,delta,source,reference_id,reason,idempotency_key,reversal_of)
 values(wallet,p_delta,p_source,p_ref,p_reason,key,p_reversal) returning id into entry;
 return entry;
end $$;
create function network_economy.threshold(p_level integer,p_base integer,p_step integer) returns bigint
language sql immutable strict set search_path='' as $$
 select p_base::bigint*(p_level-1)+p_step::bigint*(p_level-1)*(p_level-2)/2
$$;
create function network_economy.rep(p_user uuid) returns jsonb language sql stable set search_path='' as $$
 with stats as (
   select c.*,coalesce(x.total,0) as xp from network_economy.settings s
   join network_economy.curves c on c.version=s.curve_version
   left join network_economy.xp x on x.user_id=p_user
 ), calculated as (
   select s.*, (select max(l) from generate_series(1,s.cap) l
      where network_economy.threshold(l,s.base,s.step)<=s.xp) as level from stats s
 )
 select jsonb_build_object('xp',c.xp,'level',c.level,'cap',c.cap,'version',c.version,'rank',to_jsonb(r),
   'floor',network_economy.threshold(c.level,c.base,c.step),
   'next',case when c.level<c.cap then network_economy.threshold(c.level+1,c.base,c.step) end)
 from calculated c left join lateral (
   select * from network_economy.ranks where min_level<=c.level order by min_level desc limit 1
 ) r on true
$$;
create function network_economy.grant_item(p_user uuid,p_item uuid,p_source text,p_ref uuid)
returns void language sql set search_path='' as $$
 insert into public.player_inventory(user_id,game_key,product_id,item_key,item_type,quantity,item_metadata)
 select p_user,p.game_key,p.id,p.item_key,p.item_type,1,p.item_metadata||jsonb_build_object(
    'network_source',p_source,'network_reference',p_ref)
 from public.shop_products p where p.id=p_item
 on conflict(user_id,product_id) do nothing
$$;
create function network_economy.unlock(p_user uuid) returns void language plpgsql set search_path='' as $$
declare reward record;
begin
 for reward in
   insert into network_economy.milestone_grants(user_id,level,product_id)
   select p_user,level,product_id from network_economy.milestones
   where level <= (network_economy.rep(p_user)->>'level')::integer
   on conflict do nothing returning level,product_id
 loop
   perform network_economy.grant_item(p_user,reward.product_id,'level',null);
 end loop;
end $$;
create function network_economy.add_xp(p_user uuid,p_delta bigint,p_source text,p_ref uuid,p_reason text)
returns void language plpgsql set search_path='' as $$
begin
 if p_delta=0 then return; end if;
 perform network_economy.lock_member(p_user);
 insert into network_economy.xp_ledger(user_id,delta,source,reference_id,reason)
 values(p_user,p_delta,p_source,p_ref,p_reason) on conflict do nothing;
 if not found then return; end if;
 insert into network_economy.xp(user_id) values(p_user) on conflict do nothing;
 update network_economy.xp set total=total+p_delta where user_id=p_user and total+p_delta>=0;
 if not found then raise exception 'XP cannot be negative'; end if;
 perform network_economy.unlock(p_user);
end $$;

-- Preserve the original game purchase implementation behind a scope-checking entry point.
alter function public.purchase_shop_product(uuid,integer) set schema network_economy;
revoke all on function network_economy.purchase_shop_product(uuid,integer) from public,anon,authenticated;
create function public.purchase_shop_product(p_product_id uuid,p_quantity integer default 1)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); destination public.game_key;
begin
 perform network_economy.lock_member(actor);
 select game_key into destination from public.shop_products where id=p_product_id for update;
 if found and destination is null then raise exception 'Use the NetwØrk marketplace'; end if;
 if exists(select from network_economy.items where product_id=p_product_id) and
    (p_quantity<>1 or exists(select from public.player_inventory where user_id=actor and product_id=p_product_id)) then
   raise exception 'One entitlement per account';
 end if;
 return network_economy.purchase_shop_product(p_product_id,p_quantity);
end $$;

create function network_economy.guard_product_identity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (old.game_key,old.item_key,old.item_type,old.currency_code) is distinct from
    (new.game_key,new.item_key,new.item_type,new.currency_code) and
    exists(select from network_economy.items where product_id=old.id) then
   raise exception 'NetwØrk cosmetic identity is permanent';
 end if;
 if new.game_key is null and new.active then raise exception 'Publish through the NetwØrk marketplace'; end if;
 return new;
end $$;
create trigger network_cosmetic_product_identity before update on public.shop_products
 for each row execute function network_economy.guard_product_identity();

create function network_economy.catalog(p_user uuid,p_owned boolean) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(row) order by row.featured desc,row.created_at desc,row.name),'[]')
 from (
   select p.id,p.name,p.description,p.created_at,i.category,i.acquisition,i.featured,i.asset,i.preview,i.placeholder,
    i.collection_id,c.name as collection_name,r.id as rarity,r.name as rarity_name,r.color,
    coalesce(i.price_override,d.price) as price,
    v.acquired_at, coalesce(v.item_metadata->>'network_source','legacy') as source,
    array(select destination from network_economy.compatibility where product_id=p.id order by destination) as games,
    array(select context from network_economy.equipped where user_id=p_user and product_id=p.id order by context) as equipped,
    i.prerequisite is null or exists(select from public.player_inventory q where q.user_id=p_user and q.product_id=i.prerequisite) as eligible
   from public.shop_products p join network_economy.items i on i.product_id=p.id
   join network_economy.rarities r on r.id=i.rarity
   left join network_economy.collections c on c.id=i.collection_id
   left join network_economy.prices d on d.category=i.category and d.rarity=i.rarity
   left join public.player_inventory v on v.user_id=p_user and v.product_id=p.id
   where (p_owned and v.product_id is not null) or (
     not p_owned and i.published and i.acquisition='market' and not i.placeholder
     and coalesce(i.available_from,'-infinity')<=now() and coalesce(i.available_until,'infinity')>now()
   )
 ) row
$$;

create function public.network_economy_config_v1() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('enabled',enabled,'names',names,
   'catalog',case when enabled then network_economy.catalog(null,false) else '[]'::jsonb end)
 from network_economy.settings where public.data_api_token_audience_allowed()
$$;

create function public.network_purchase_v1(p_product uuid,p_request uuid,p_quote bigint)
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
 select coalesce(item.price_override,(select price from network_economy.prices where category=item.category and rarity=item.rarity)) into cost;
 if cost is null or cost<>p_quote then raise exception 'Price changed. Refresh and confirm the new price.'; end if;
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

create function network_economy.compatible(p_item uuid,p_context text) returns boolean
language sql stable set search_path='' as $$
 select not exists(select from network_economy.compatibility where product_id=p_item)
    or exists(select from network_economy.compatibility where product_id=p_item and destination=p_context)
$$;
create function public.network_equip_v1(p_context text,p_category text,p_item uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member();
begin
 perform network_economy.require_enabled();
 perform network_economy.lock_member(actor);
 if p_context is null or (p_context<>'network' and not exists(select from public.network_destinations where slug=p_context)) then
   raise exception 'Unknown destination';
 end if;
 if p_item is null then
   delete from network_economy.equipped where user_id=actor and context=p_context and category=p_category;
 elsif not exists(select from network_economy.items i join public.player_inventory v on v.product_id=i.product_id
   where v.user_id=actor and i.product_id=p_item and i.category=p_category and not i.placeholder and i.category<>'bundle'
    and network_economy.compatible(p_item,p_context)) then
   raise exception 'Cosmetic unavailable for this slot';
 else
   insert into network_economy.equipped values(actor,p_context,p_category,p_item)
   on conflict(user_id,context,category) do update set product_id=excluded.product_id;
 end if;
end $$;

revoke all on all functions in schema network_economy from public,anon,authenticated;
revoke all on function public.network_economy_config_v1(),public.network_purchase_v1(uuid,uuid,bigint),
 public.network_equip_v1(text,text,uuid),public.purchase_shop_product(uuid,integer) from public,anon,authenticated;
grant execute on function public.network_economy_config_v1() to anon,authenticated;
grant execute on function public.network_purchase_v1(uuid,uuid,bigint),public.network_equip_v1(text,text,uuid),
 public.purchase_shop_product(uuid,integer) to authenticated;
