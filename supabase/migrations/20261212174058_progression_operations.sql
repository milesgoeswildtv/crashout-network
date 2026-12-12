-- A placeholder is a durable entitlement with a reserved product ID and no renderable asset.
with seed(sku,name,category,rarity,level) as (values
 ('REP-01-AVATAR','Starter avatar','avatar','common',1),
 ('REP-01-TITLE','Lurker title','title','common',1),
 ('REP-05-BANNER','NetwØrk banner','banner','common',5),
 ('REP-10-BORDER','NetwØrk profile border','profile-border','rare',10),
 ('REP-15-AVATAR-A','Avatar collection · I','avatar','rare',15),
 ('REP-15-AVATAR-B','Avatar collection · II','avatar','rare',15),
 ('REP-20-BORDER','Animated profile border','profile-border','legendary',20),
 ('REP-25-THEME','NetwØrk profile theme','profile-theme','legendary',25),
 ('REP-30-BANNER','Animated banner','banner','legendary',30),
 ('REP-35-COSMETIC','Most Wanted cosmetic','overlay','legendary',35),
 ('REP-40-THEME','Animated profile theme','profile-theme','degen',40),
 ('REP-45-FRAME','Animated avatar frame','avatar-frame','degen',45),
 ('REP-50-SIGNATURE-A','Certified Degen signature avatar','avatar','degen',50),
 ('REP-50-SIGNATURE-B','Certified Degen signature banner','banner','degen',50),
 ('STREET-FIRST','First Offense avatar','avatar','common',null),
 ('STREET-BLOOD','Blood on Your Hands banner','banner','rare',null),
 ('STREET-CAREER','Career Criminal title','title','rare',null),
 ('STREET-INTEREST','Person of Interest border','profile-border','legendary',null),
 ('STREET-NOLIFE','No Life Detected banner','banner','legendary',null),
 ('STREET-PROBLEM','The Problem exclusive cosmetic','overlay','degen',null)
), products as (
 insert into public.shop_products(sku,name,currency_code,price,item_type,item_key)
 select sku,name,'COIN',1,'cosmetic',lower(sku) from seed returning id,sku
), items as (
 insert into network_economy.items(product_id,rarity,category,acquisition,placeholder)
 select p.id,s.rarity,s.category,'earned',s.category<>'title' from products p join seed s using(sku)
 returning product_id
)
insert into network_economy.milestones
select s.level,p.id from products p join items i on i.product_id=p.id join seed s using(sku) where s.level is not null;

insert into network_economy.collections values ('rep-avatar-collection','REP Avatar Collection'),('certified-degen','Certified Degen Signature Collection');
update network_economy.items i set collection_id=case when p.sku like 'REP-15-%' then 'rep-avatar-collection' else 'certified-degen' end
from public.shop_products p where i.product_id=p.id and (p.sku like 'REP-15-%' or p.sku like 'REP-50-%');

with library(code,name,description,category,event,target,difficulty,coin,xp,reward) as (values
 ('bad-company','BAD COMPANY','Complete 2 eligible matches.','daily','match_completed',2,'standard',100,150,null),
 ('guilty-as-charged','GUILTY AS CHARGED','Win a match as the Killer.','daily','killer_victory',1,'challenging',150,225,null),
 ('not-today-satan','NOT TODAY, SATAN','Successfully escape Headquarters.','daily','survivor_escaped',1,'standard',125,175,null),
 ('blue-collar','BLUE COLLAR','Complete a generator.','daily','generator_completed',1,'easy',75,100,null),
 ('lifeline','LIFELINE','Revive another Survivor.','daily','survivor_revived',1,'standard',100,150,null),
 ('snitch','SNITCH','Correctly identify the Killer.','daily','killer_identified',1,'standard',100,150,null),
 ('accomplice','ACCOMPLICE','Win as a Survivor.','daily','survivor_victory',1,'standard',100,150,null),
 ('still-breathing','STILL BREATHING','Complete a match without being downed.','daily','no_downs',1,'challenging',150,225,null),
 ('creature-of-habit','CREATURE OF HABIT','Complete one eligible match.','daily','match_completed',1,'very_easy',50,75,null),
 ('social-liability','SOCIAL LIABILITY','Complete a match with a NetwØrk friend.','daily','friend_match_completed',1,'easy',75,100,null),
 ('chronically-online','CHRONICALLY ONLINE','Complete 10 matches.','weekly','match_completed',10,'weekly',350,500,null),
 ('public-enemy','PUBLIC ENEMY','Win 3 matches as the Killer.','weekly','killer_victory',3,'weekly',500,750,null),
 ('repeat-offender','REPEAT OFFENDER','Win 5 matches.','weekly','match_won',5,'weekly',400,600,null),
 ('community-service','COMMUNITY SERVICE','Revive 5 Survivors.','weekly','survivor_revived',5,'weekly',350,500,null),
 ('unemployed-behavior','UNEMPLOYED BEHAVIOR','Complete 15 daily missions.','weekly','network.mission_completed',15,'weekly',500,750,null),
 ('first-offense','FIRST OFFENSE','Complete your first match.','street','match_completed',1,'standard',100,150,'STREET-FIRST'),
 ('blood-on-your-hands','BLOOD ON YOUR HANDS','Win your first match as the Killer.','street','killer_victory',1,'difficult',200,300,'STREET-BLOOD'),
 ('career-criminal','CAREER CRIMINAL','Complete 100 matches.','street','match_completed',100,'major',500,750,'STREET-CAREER'),
 ('person-of-interest','PERSON OF INTEREST','Win 100 matches.','street','match_won',100,'major',1000,1500,'STREET-INTEREST'),
 ('no-life-detected','NO LIFE DETECTED','Complete 500 matches.','street','match_completed',500,'major',2500,3750,'STREET-NOLIFE'),
 ('the-problem','THE PROBLEM','Complete 1,000 missions.','street','network.mission_completed',1000,'major',5000,7500,'STREET-PROBLEM')
)
insert into network_economy.missions(code,name,description,category,destination,event_code,target,difficulty,coin,xp,rewards,conditions)
select l.code,l.name,l.description,l.category,
 case when l.event<>'network.mission_completed' and not (l.category='street' and l.event in ('match_completed','match_won'))
    then 'killer-among-us' end,
 case when l.event='network.mission_completed' then l.event
      when l.category='street' and l.event in ('match_completed','match_won') then 'network.'||l.event
      else 'killer-among-us.'||l.event end,
 l.target,l.difficulty,l.coin,l.xp,case when p.id is null then '{}' else array[p.id] end,
 case when l.code='unemployed-behavior' then '{"category":"daily"}'::jsonb else '{}'::jsonb end
from library l left join public.shop_products p on p.sku=l.reward and p.game_key is null;

create table network_economy.transaction_reviews (
 entry uuid primary key references public.wallet_ledger,
 status text not null check (status in ('flagged','resolved')),
 reason text not null,
 reviewed_by uuid references public.profiles on delete set null,
 reviewed_at timestamptz not null default now()
);

create function network_economy.admin() returns uuid language plpgsql stable set search_path='' as $$
declare actor uuid:=network_economy.member();
begin
 if not public.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 return actor;
end $$;
create function network_economy.relation_rows(p_table regclass) returns jsonb language plpgsql stable set search_path='' as $$
declare result jsonb;
begin
 execute format('select coalesce(jsonb_agg(to_jsonb(t)),''[]'') from %s t',p_table) into result;
 return result;
end $$;

create function network_economy.save_item(p jsonb) returns text language plpgsql set search_path='' as $$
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
    or coalesce(item.price_override,(select price from network_economy.prices where category=item.category and rarity=item.rarity)) is null) then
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
       (i.category<>item.category or i.acquisition<>item.acquisition)) then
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
   item.available_from,item.available_until,item.prerequisite)
 on conflict(product_id) do update set rarity=excluded.rarity,collection_id=excluded.collection_id,
   price_override=excluded.price_override,asset=excluded.asset,preview=excluded.preview,placeholder=excluded.placeholder,
   featured=excluded.featured,published=excluded.published,available_from=excluded.available_from,
   available_until=excluded.available_until,prerequisite=excluded.prerequisite;
 delete from network_economy.compatibility where product_id=id;
 insert into network_economy.compatibility select id,g from unnest(games) g;
 delete from network_economy.bundle_members where bundle=id;
 insert into network_economy.bundle_members select id,m from unnest(members) m;
 delete from network_economy.equipped eq where eq.product_id=id and
   (coalesce(item.placeholder,false) or not network_economy.compatible(id,eq.context));
 return id::text;
end $$;

create function public.network_admin_save_v1(p_kind text,p jsonb,p_reason text)
returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.admin(); target text; m network_economy.missions; key text; value jsonb;
begin
 if length(trim(coalesce(p_reason,''))) not between 3 and 500 or jsonb_typeof(p) is distinct from 'object'
   or pg_column_size(p)>20000 then raise exception 'Supply a reason and valid configuration'; end if;
 case p_kind
 when 'mission' then
   m:=jsonb_populate_record(null::network_economy.missions,p);
   if exists(select from jsonb_each(coalesce(m.conditions,'{}')) c
       where c.key not in ('mode','category','difficulty') or jsonb_typeof(c.value)<>'string' or length(c.value::text)>65)
      or exists(select from unnest(coalesce(m.rewards,'{}')) r
        where not exists(select from network_economy.items i where i.product_id=r and i.acquisition='earned'))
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
     coalesce(m.rewards,'{}'),coalesce(m.min_level,1),coalesce(m.weight,1),coalesce(m.state,'draft'),m.starts_at,m.ends_at
   on conflict(id) do update set code=excluded.code,name=excluded.name,description=excluded.description,category=excluded.category,
     destination=excluded.destination,event_code=excluded.event_code,alternate_event=excluded.alternate_event,conditions=excluded.conditions,
     target=excluded.target,difficulty=excluded.difficulty,coin=excluded.coin,xp=excluded.xp,rewards=excluded.rewards,min_level=excluded.min_level,
     weight=excluded.weight,state=excluded.state,starts_at=excluded.starts_at,ends_at=excluded.ends_at
   returning id::text into target;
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
   if not exists(select from network_economy.items where product_id=(p->>'product_id')::uuid and acquisition='earned') then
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

create table network_economy.adjustments (
 id uuid primary key, user_id uuid not null references public.profiles on delete cascade,
 actor uuid references public.profiles on delete set null, kind text not null, amount integer,
 reference uuid, reason text not null, created_at timestamptz not null default now()
);
create function public.network_admin_adjust_v1(p_request uuid,p_player text,p_kind text,p_amount integer,p_ref uuid,p_reason text)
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
   if not exists(select from network_economy.items where product_id=p_ref) then raise exception 'Cosmetic ID required'; end if;
   perform network_economy.grant_item(member_id,p_ref,'adjustment',p_request);
 when 'reversal' then
   select l.* into strict entry from public.wallet_ledger l join public.game_wallets w on w.id=l.wallet_id
    where l.id=p_ref and w.user_id=member_id and w.game_key is null and l.reversal_of is null;
   perform network_economy.coin(member_id,-entry.delta,'reversal',p_request,p_reason,entry.id);
 else raise exception 'Invalid adjustment type';
 end case;
 insert into network_economy.adjustments values(p_request,member_id,actor,p_kind,p_amount,p_ref,p_reason,now());
 insert into public.audit_log(actor,action,target_type,target_id,metadata)
 values(actor,'economy.'||p_kind,'profile',member_id::text,jsonb_build_object('request',p_request,'amount',p_amount,'reference',p_ref,'reason',p_reason));
 return result;
end $$;

create function network_economy.resolve_member(p_destination text,p_identity text) returns uuid
language plpgsql stable set search_path='' as $$
declare match uuid;
begin
 select p.id into match from network_economy.sources s join public.network_destinations d on d.slug=s.destination
 left join public.game_links l on l.game_key=d.game_key and l.external_player_id=p_identity
 join public.profiles p on (s.identity='oidc_subject' and p.id::text=lower(p_identity)) or
   (s.identity='linked' and p.id=l.user_id)
 where s.destination=p_destination and s.enabled;
 return match;
end $$;
create function public.network_destination_entitlements_v1(p_destination text,p_identity text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member_id uuid:=network_economy.resolve_member(p_destination,p_identity);
begin
 if member_id is null or not (select enabled from network_economy.settings) then return null; end if;
 return jsonb_build_object('rep',network_economy.rep(member_id),'items',coalesce((
   select jsonb_agg(jsonb_build_object('id',p.id,'key',p.item_key,'category',i.category,'asset',i.asset,
     'equipped',exists(select from network_economy.equipped e where e.user_id=member_id and e.product_id=p.id and e.context=p_destination)))
   from public.player_inventory v join public.shop_products p on p.id=v.product_id
   join network_economy.items i on i.product_id=v.product_id
   where v.user_id=member_id and not i.placeholder and network_economy.compatible(i.product_id,p_destination)
 ),'[]'));
end $$;

create function public.network_admin_read_v1(p_player text default '')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=network_economy.admin(); member_id uuid;
begin
 select id into member_id from public.profiles where player_id=upper(p_player);
 return jsonb_build_object(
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
     )
   )
 );
end $$;

-- Respect existing profile visibility and the member's verified-progress preference.
create function public.network_profile_cosmetics_v1(p_players text[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); result jsonb;
begin
 if coalesce(cardinality(p_players),0)>100 then raise exception 'Limit profile lookups to 100 members'; end if;
 if not (select enabled from network_economy.settings) then return '{}'::jsonb; end if;
 select coalesce(jsonb_object_agg(p.player_id,jsonb_build_object(
  'rep',case when pref.show_progress or p.id=actor then network_economy.rep(p.id)-'xp'-'floor'-'next' end,
  'items',coalesce((select jsonb_object_agg(eq.category,jsonb_build_object('name',prod.name,
    'asset',item.asset,'rarity',r.name,'color',r.color))
    from network_economy.equipped eq join network_economy.items item on item.product_id=eq.product_id
    join public.shop_products prod on prod.id=item.product_id join network_economy.rarities r on r.id=item.rarity
    where eq.user_id=p.id and eq.context='network' and not item.placeholder
      and eq.category in ('avatar','banner','profile-border','profile-theme','avatar-frame','title')),'{}')
 )), '{}') into result
 from public.profiles p left join public.network_royalty_preferences pref on pref.user_id=p.id
 where p.player_id=any(p_players) and not exists(
   select from public.user_blocks b where (b.blocker=p.id and b.blocked=actor) or (b.blocker=actor and b.blocked=p.id));
 return result;
end $$;
revoke all on function public.network_profile_cosmetics_v1(text[]) from public,anon,authenticated;
grant execute on function public.network_profile_cosmetics_v1(text[]) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('network-cosmetics','network-cosmetics',true,5242880,array['image/png','image/jpeg','image/webp','image/gif']);
create policy network_cosmetic_assets_insert on storage.objects for insert to authenticated
 with check(bucket_id='network-cosmetics' and public.data_api_token_audience_allowed() and public.is_admin());
-- Storage access is audited even when an asset has not yet been associated with an item.
create function network_economy.audit_asset() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.audit_log(actor,action,target_type,target_id) values(auth.uid(),'economy.asset_uploaded','storage',new.name);
 return new;
end $$;
create trigger network_cosmetic_asset_upload after insert on storage.objects
 for each row when (new.bucket_id='network-cosmetics') execute function network_economy.audit_asset();

do $$
declare t record;
begin
 for t in select tablename from pg_tables where schemaname='network_economy' loop
   execute format('alter table network_economy.%I enable row level security',t.tablename);
 end loop;
end $$;
revoke all on all functions in schema network_economy from public,anon,authenticated;
revoke all on function public.network_admin_save_v1(text,jsonb,text),public.network_admin_adjust_v1(uuid,text,text,integer,uuid,text),
 public.network_admin_read_v1(text),public.network_destination_entitlements_v1(text,text) from public,anon,authenticated;
grant execute on function public.network_admin_save_v1(text,jsonb,text),public.network_admin_adjust_v1(uuid,text,text,integer,uuid,text),
 public.network_admin_read_v1(text) to authenticated;
grant execute on function public.network_destination_entitlements_v1(text,text) to service_role;
