-- The Network owns balances, catalog, and entitlements. Only narrow RPCs cross the API boundary.
create schema economy;
revoke all on schema economy from public, anon, authenticated, service_role;
alter default privileges in schema economy revoke execute on functions from public;

create table economy.settings (
  singleton boolean primary key default true check(singleton),
  currency_name text check(length(trim(currency_name)) between 1 and 40),
  currency_symbol text check(length(currency_symbol) between 1 and 8),
  enabled boolean not null default false,
  initial_distribution bigint not null default 0 check(initial_distribution between 0 and 9007199254740991),
  daily_reward_cap bigint check(daily_reward_cap between 0 and 9007199254740991),
  check(not enabled or (currency_name is not null and currency_symbol is not null))
);
insert into economy.settings default values;

create table economy.experiences (
  key text primary key check(key ~ '^[a-z0-9][a-z0-9-]{1,47}$'),
  name text not null check(length(trim(name)) between 1 and 80),
  branding_url text check(branding_url ~ '^https://[^[:space:]]+$'),
  destination_slug text references public.network_destinations(slug),
  status text not null default 'setup' check(status in ('setup','ready','maintenance','retired')),
  missions boolean not null default false
);
insert into economy.experiences(key,name,destination_slug,status,missions) values
  ('network','CRASHØUT NETWØRK',null,'ready',true),
  ('guest-list','Guest Łist','guest-list','setup',false),
  ('killer-among-us','Killeя Amøng Us','killer-among-us','setup',false);

create table economy.categories (
  key text primary key check(key ~ '^[a-z0-9][a-z0-9-]{1,47}$'),
  label text not null check(length(trim(label)) between 1 and 80)
);
insert into economy.categories values
  ('character-skins','Character skins'), ('weapon-skins','Weapon skins'), ('arenas','Maps and arenas'),
  ('profile-borders','Profile borders'), ('profile-backgrounds','Profile backgrounds'),
  ('character-cards','Character cards'), ('overlays','Interface overlays'), ('animations','Animations'),
  ('effects','Visual effects'), ('titles','Titles'), ('badges','Badges'), ('emotes','Emotes'),
  ('reactions','Reactions'), ('collectibles','Collectibles'), ('legacy','Legacy items');

create table economy.experience_categories (
  experience text references economy.experiences(key),
  category text references economy.categories(key),
  primary key(experience,category)
);
insert into economy.experience_categories select 'network',key from economy.categories
  where key in ('profile-borders','profile-backgrounds','titles','badges','reactions','collectibles');

create table economy.slots (
  experience text references economy.experiences(key),
  key text check(key ~ '^[a-z0-9][a-z0-9-]{1,47}$'),
  label text not null check(length(trim(label)) between 1 and 80),
  category text not null,
  primary key(experience,key),
  unique(experience,key,category),
  foreign key(experience,category) references economy.experience_categories(experience,category)
);
insert into economy.slots values
  ('network','title','Profile title','titles'),
  ('network','border','Profile border','profile-borders'),
  ('network','background','Profile background','profile-backgrounds'),
  ('network','badge','Profile badge','badges');

create table economy.items (
  key text primary key check(key ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  name text not null check(length(trim(name)) between 1 and 100),
  description text not null default '' check(length(description)<=1000),
  category text not null references economy.categories(key),
  image_url text check(image_url ~ '^https://[^[:space:]]+$'),
  rarity text check(length(rarity)<=40),
  state text not null default 'draft' check(state in ('draft','released','retired')),
  acquisition text not null check(acquisition in ('store','mission','achievement','promotion','event','admin','legacy','multiple')),
  released_at timestamptz not null default now(),
  version integer not null default 1 check(version>0),
  unique(key,category)
);

create table economy.compatibility (
  item text,
  experience text,
  category text not null,
  slot text,
  asset_key text check(asset_key ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,159}$'),
  asset_version integer check(asset_version>0),
  active boolean not null default false,
  access_rule text not null default 'cosmetic' check(access_rule in ('cosmetic','private_content')),
  primary key(item,experience),
  foreign key(item,category) references economy.items(key,category),
  foreign key(experience,category) references economy.experience_categories(experience,category),
  foreign key(experience,slot,category) references economy.slots(experience,key,category),
  check(not active or (asset_key is not null and asset_version is not null)),
  check(category <> 'arenas' or (access_rule='private_content' and slot is null)),
  check(access_rule='cosmetic' or slot is null)
);

create table economy.listings (
  id uuid primary key default gen_random_uuid(),
  name text not null check(length(trim(name)) between 1 and 100),
  description text not null default '' check(length(description)<=1000),
  image_url text check(image_url ~ '^https://[^[:space:]]+$'),
  price bigint not null check(price between 1 and 9007199254740991),
  version integer not null default 1 check(version>0),
  featured boolean not null default false,
  state text not null default 'draft' check(state in ('draft','published','retired')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz check(ends_at > starts_at),
  stock bigint check(stock>=0),
  minimum_account_days integer not null default 0 check(minimum_account_days between 0 and 3650)
);
create index economy_listings_schedule_idx on economy.listings(starts_at,id) where state='published';
create table economy.listing_items (
  listing uuid references economy.listings(id),
  item text references economy.items(key),
  primary key(listing,item)
);
create index economy_listing_items_item_idx on economy.listing_items(item);

create table economy.accounts (
  user_id uuid primary key references public.profiles(id) on delete restrict,
  balance bigint not null default 0 check(balance between 0 and 9007199254740991),
  initialized boolean not null default false
);
create table economy.ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references economy.accounts(user_id),
  delta bigint not null check(delta between -9007199254740991 and 9007199254740991 and delta<>0),
  balance_after bigint not null check(balance_after between 0 and 9007199254740991),
  kind text not null check(kind in ('initial','mission','gameplay','purchase','grant','promotion','refund','reversal','migration')),
  source text not null check(length(source) between 1 and 160),
  reference text not null check(length(reference) between 1 and 200),
  at timestamptz not null default now(),
  unique(user_id,reference)
);
create index economy_ledger_history_idx on economy.ledger(user_id,at desc,id);
create index economy_ledger_earning_idx on economy.ledger(user_id,at) where kind in ('mission','gameplay','promotion');

create table economy.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references economy.accounts(user_id),
  request_id uuid not null,
  listing uuid not null references economy.listings(id),
  listing_version integer not null,
  name text not null,
  price bigint not null check(price>0),
  items text[] not null check(cardinality(items)>0),
  category text not null,
  experiences text[] not null,
  ledger_id uuid not null unique references economy.ledger(id),
  at timestamptz not null default now(),
  refunded_at timestamptz,
  unique(user_id,request_id)
);
create index economy_purchases_history_idx on economy.purchases(user_id,at desc,id);
create index economy_purchases_listing_idx on economy.purchases(listing);

create table economy.entitlement_grants (
  user_id uuid references economy.accounts(user_id),
  item text references economy.items(key),
  kind text not null check(kind in ('purchase','mission','achievement','promotion','event','admin','migration')),
  reference text check(length(reference) between 1 and 200),
  quantity bigint not null default 1 check(quantity>0),
  at timestamptz not null default now(),
  metadata jsonb not null default '{}' check(jsonb_typeof(metadata)='object'),
  revoked_at timestamptz,
  primary key(user_id,item,reference)
);
create index economy_entitlements_active_idx on economy.entitlement_grants(user_id,item) where revoked_at is null;
create view economy.owned as
  select user_id,item,min(at) acquired_at,
    array_agg(distinct kind order by kind) sources,
    greatest(coalesce(sum(quantity) filter (where kind='migration'),0),1) quantity
  from economy.entitlement_grants where revoked_at is null group by user_id,item;

create table economy.loadouts (
  user_id uuid references economy.accounts(user_id),
  experience text,
  slot text,
  item text not null,
  equipped_at timestamptz not null default now(),
  primary key(user_id,experience,slot),
  foreign key(experience,slot) references economy.slots(experience,key),
  foreign key(item,experience) references economy.compatibility(item,experience)
);

create table economy.rejections (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  operation text not null,
  reason text not null,
  at timestamptz not null default now()
);
create index economy_rejections_at_idx on economy.rejections(at);

create table economy.request_limits (
  actor text,
  operation text,
  window_start timestamptz not null,
  attempts integer not null check(attempts>0),
  primary key(actor,operation)
);

create function economy.member(player uuid) returns uuid language plpgsql stable set search_path='' as $$
begin
  if player is null or not coalesce(public.data_api_token_audience_allowed(),false)
      or not exists(select 1 from public.profiles where id=player) then
    raise exception 'Network sign-in required' using errcode='42501';
  end if;
  return player;
end;
$$;

create function economy.staff(p_actor uuid) returns uuid language plpgsql stable set search_path='' as $$
declare player uuid:=economy.member(p_actor);
begin
  if not coalesce(public.is_admin(),false) then
    raise exception 'Economy administrator access required' using errcode='42501';
  end if;
  return player;
end;
$$;

create function economy.lock_account(player uuid) returns economy.accounts language plpgsql set search_path='' as $$
declare account economy.accounts;
begin
  insert into economy.accounts(user_id) values(player) on conflict do nothing;
  select * into strict account from economy.accounts where user_id=player for update;
  return account;
end;
$$;

create function economy.post(player uuid, amount bigint, kind text, source text, ref text)
returns economy.ledger language plpgsql set search_path='' as $$
declare
  account economy.accounts;
  receipt economy.ledger;
  next_balance numeric;
begin
  account:=economy.lock_account(player);
  select * into receipt from economy.ledger l where l.user_id=player and l.reference=ref;
  if found then
    if (receipt.delta,receipt.kind,receipt.source) is distinct from (amount,kind,source) then
      raise exception 'Transaction reference conflict';
    end if;
    return receipt;
  end if;
  next_balance:=account.balance::numeric+amount;
  if amount is null or amount=0 or next_balance not between 0 and 9007199254740991 then
    raise exception 'Invalid or insufficient balance';
  end if;
  update economy.accounts set balance=next_balance::bigint where user_id=player;
  insert into economy.ledger(user_id,delta,balance_after,kind,source,reference)
    values(player,amount,next_balance::bigint,kind,source,ref) returning * into receipt;
  return receipt;
end;
$$;

create function economy.initialize(player uuid) returns void language plpgsql set search_path='' as $$
declare cfg economy.settings;
begin
  if (economy.lock_account(player)).initialized then return; end if;
  select * into cfg from economy.settings;
  if not cfg.enabled then return; end if;
  if cfg.initial_distribution>0 then
    perform economy.post(player,cfg.initial_distribution,'initial','network','initial-distribution');
  end if;
  update economy.accounts set initialized=true where user_id=player;
end;
$$;

create function economy.limit_request(actor_key text, action text, cap integer)
returns boolean language sql volatile set search_path='' as $$
  insert into economy.request_limits as prior(actor,operation,window_start,attempts)
    values(actor_key,action,date_trunc('minute',statement_timestamp()),1)
  on conflict(actor,operation) do update set
    attempts=case when prior.window_start=excluded.window_start then least(prior.attempts+1,cap+1) else 1 end,
    window_start=excluded.window_start returning attempts<=cap
$$;

create function economy.reject(player uuid, operation text, reason text) returns jsonb
language plpgsql set search_path='' as $$
begin
  insert into economy.rejections(user_id,operation,reason) values(player,operation,reason);
  return jsonb_build_object('ok',false,'error',reason);
end;
$$;

create function economy.item_payload(item_key text)
returns jsonb language sql stable set search_path='' as $$
  select to_jsonb(i) || jsonb_build_object('compatibility',coalesce((
    select jsonb_agg(jsonb_build_object('experience',c.experience,'slot',c.slot,
      'available',c.active and e.status='ready' and i.state='released','access_rule',c.access_rule)
      order by c.experience)
    from economy.compatibility c join economy.experiences e on e.key=c.experience
    where c.item=i.key and e.status<>'retired'
  ),'[]'::jsonb)) from economy.items i where i.key=item_key
$$;

create function economy.catalog() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'currency',jsonb_build_object('name',s.currency_name,'symbol',s.currency_symbol,'enabled',s.enabled),
    'experiences',coalesce((select jsonb_agg(to_jsonb(e)||jsonb_build_object('categories',coalesce((
      select jsonb_agg(to_jsonb(c) order by c.label) from economy.experience_categories ec join economy.categories c on c.key=ec.category
      where ec.experience=e.key),'[]'::jsonb)) order by e.name) from economy.experiences e where e.status<>'retired'),'[]'::jsonb),
    'listings',coalesce((select jsonb_agg((to_jsonb(l)-'price'-'stock') || jsonb_build_object(
      'price',l.price::text, 'stock',l.stock::text, 'items',x.items) order by l.featured desc,l.starts_at desc,l.id)
      from economy.listings l cross join lateral (
        select jsonb_agg(economy.item_payload(li.item) order by li.item) items, bool_and(
          i.state='released' and i.released_at<=now() and i.acquisition in ('store','multiple')
        ) available
        from economy.listing_items li join economy.items i on i.key=li.item where li.listing=l.id
      ) x where l.state='published' and l.starts_at<=now() and (l.ends_at is null or l.ends_at>now())
        and x.available
    ),'[]'::jsonb)) from economy.settings s
$$;

create function public.economy_catalog_v1() returns jsonb
language sql stable set search_path='' as $$ select economy.catalog() $$;

create function economy.account_payload(player uuid, destination text default null)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'balance',case when destination is null then coalesce((select balance::text from economy.accounts where user_id=player),'0') end,
    'inventory',coalesce((select jsonb_agg(jsonb_build_object('item',economy.item_payload(o.item),
      'acquired_at',o.acquired_at,'sources',o.sources,'quantity',o.quantity::text,
      'asset',case when destination is not null then jsonb_build_object(
        'key',c.asset_key,'version',c.asset_version,'slot',c.slot,'access_rule',c.access_rule) end)
      order by o.acquired_at desc,o.item)
      from economy.owned o join economy.items i on i.key=o.item
      left join economy.compatibility c on c.item=o.item and c.experience=destination
      where o.user_id=player and (destination is null or (i.state='released' and c.active))), '[]'::jsonb),
    'loadout',coalesce((select jsonb_agg(to_jsonb(l)-'user_id' || jsonb_build_object(
      'asset_key',c.asset_key,'asset_version',c.asset_version) order by l.experience,l.slot)
      from economy.loadouts l join economy.compatibility c on (c.item,c.experience)=(l.item,l.experience)
      join economy.items i on i.key=l.item join economy.experiences e on e.key=l.experience
      join economy.owned o on (o.user_id,o.item)=(l.user_id,l.item)
      where l.user_id=player and (destination is null or l.experience=destination)
        and c.active and c.slot=l.slot and i.state='released' and e.status='ready'),'[]'::jsonb)
  )
$$;

create function public.economy_account_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
declare player uuid:=economy.member(auth.uid());
begin
  if not exists(select 1 from economy.accounts where user_id=player and initialized) and
    exists(select 1 from economy.settings where enabled) then perform economy.initialize(player); end if;
  return economy.account_payload(player) || jsonb_build_object(
    'receipts',coalesce((select jsonb_agg((to_jsonb(p)-'user_id'-'request_id'-'price') ||
      jsonb_build_object('price',p.price::text) order by p.at desc,p.id)
      from (select * from economy.purchases where user_id=player order by at desc,id limit 30) p),'[]'::jsonb),
    'legacy_wallets',coalesce((select jsonb_agg(jsonb_build_object('game',w.game_key,'currency',w.currency_code,
      'balance',w.balance::text)) from public.game_wallets w where w.user_id=player),'[]'::jsonb)
  );
end;
$$;

create function public.economy_buy_v1(p_listing uuid,p_version integer,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  player uuid:=economy.member(auth.uid());
  prior economy.purchases;
  listing economy.listings;
  bundle text[];
  valid boolean;
  category_key text;
  destination_keys text[];
  receipt economy.ledger;
  sale uuid:=gen_random_uuid();
begin
  if not economy.limit_request(player::text,'purchase',20) then
    return jsonb_build_object('ok',false,'error','rate_limited');
  end if;
  if p_listing is null or p_version is null or p_request is null then
    return economy.reject(player,'purchase','invalid_request');
  end if;
  perform economy.lock_account(player);
  select * into prior from economy.purchases where user_id=player and request_id=p_request;
  if found then
    if prior.listing<>p_listing or prior.listing_version<>p_version then
      return economy.reject(player,'purchase','request_conflict');
    end if;
    return jsonb_build_object('ok',true,'purchase_id',prior.id,'price',prior.price::text,'replayed',true);
  end if;
  if not exists(select 1 from economy.settings where enabled) then
    return economy.reject(player,'purchase','economy_unavailable');
  end if;
  select * into listing from economy.listings where id=p_listing for update;
  if not found or listing.state<>'published' or listing.starts_at>now() or listing.ends_at<=now() or listing.stock=0 then
    return economy.reject(player,'purchase','listing_unavailable');
  end if;
  if listing.version<>p_version then return economy.reject(player,'purchase','listing_changed'); end if;
  if not exists(select 1 from public.profiles where id=player
     and created_at<=now()-make_interval(days=>listing.minimum_account_days)) then
    return economy.reject(player,'purchase','not_eligible');
  end if;
  -- Item edits serialize with validation ahead of debit.
  perform i.key from economy.listing_items li join economy.items i on i.key=li.item
    where li.listing=p_listing order by i.key for share of i;
  select array_agg(i.key order by i.key),
    bool_and(i.state='released' and i.released_at<=now() and i.acquisition in ('store','multiple'))
    into bundle,valid from economy.listing_items li join economy.items i on i.key=li.item where li.listing=p_listing;
  if not coalesce(valid,false) then return economy.reject(player,'purchase','listing_unavailable'); end if;
  -- Full-price bundles are declined whenever any permanent entitlement is already owned.
  if exists(select 1 from economy.owned where user_id=player and item=any(bundle)) then
    return economy.reject(player,'purchase','already_owned');
  end if;
  perform economy.initialize(player);
  if (select balance from economy.accounts where user_id=player)<listing.price then
    return economy.reject(player,'purchase','insufficient_balance');
  end if;
  select case when cardinality(bundle)>1 then 'bundles' else i.category end into category_key
    from economy.items i where i.key=bundle[1];
  select coalesce(array_agg(distinct c.experience order by c.experience),'{}') into destination_keys
    from economy.compatibility c join economy.experiences e on e.key=c.experience
    where c.item=any(bundle) and c.active and e.status='ready';
  receipt:=economy.post(player,-listing.price,'purchase',listing.id::text,'purchase:'||sale);
  insert into economy.purchases(id,user_id,request_id,listing,listing_version,name,price,items,category,experiences,ledger_id)
    values(sale,player,p_request,p_listing,p_version,listing.name,listing.price,bundle,category_key,destination_keys,receipt.id);
  insert into economy.entitlement_grants(user_id,item,kind,reference)
    select player,unnest(bundle),'purchase','purchase:'||sale;
  if listing.stock is not null then update economy.listings set stock=stock-1 where id=p_listing; end if;
  return jsonb_build_object('ok',true,'purchase_id',sale,'price',listing.price::text,'replayed',false);
end;
$$;

create function public.economy_equip_v1(p_experience text,p_slot text,p_item text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player uuid:=economy.member(auth.uid());
begin
  if not economy.limit_request(player::text,'equip',30) then return jsonb_build_object('ok',false,'error','rate_limited'); end if;
  perform economy.lock_account(player);
  if p_item is null then
    delete from economy.loadouts where user_id=player and experience=p_experience and slot=p_slot;
  else
    if not exists(select 1 from economy.owned o join economy.compatibility c on c.item=o.item
      join economy.items i on i.key=o.item join economy.experiences e on e.key=c.experience
      where o.user_id=player and o.item=p_item and c.experience=p_experience and c.slot=p_slot
        and c.active and c.access_rule='cosmetic' and i.state='released' and e.status='ready') then
      return economy.reject(player,'equip','item_incompatible_or_unowned');
    end if;
    insert into economy.loadouts(user_id,experience,slot,item) values(player,p_experience,p_slot,p_item)
      on conflict(user_id,experience,slot) do update set item=excluded.item,equipped_at=now();
  end if;
  return jsonb_build_object('ok',true);
end;
$$;

revoke all on all tables in schema economy from public,anon,authenticated,service_role;
revoke all on all functions in schema economy from public,anon,authenticated,service_role;
revoke all on function public.economy_catalog_v1(),public.economy_account_v1(),
  public.economy_buy_v1(uuid,integer,uuid),public.economy_equip_v1(text,text,text) from public,anon,authenticated;
grant execute on function public.economy_catalog_v1() to anon,authenticated;
grant execute on function public.economy_account_v1(),public.economy_buy_v1(uuid,integer,uuid),
  public.economy_equip_v1(text,text,text) to authenticated;
