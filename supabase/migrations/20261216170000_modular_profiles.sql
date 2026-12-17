-- Profile layouts use the existing product, inventory, equipment and reward systems.
create table network_economy.profile_layouts (
 layout_key text primary key check (layout_key ~ '^[a-z][a-z0-9-]{1,47}$'),
 product_id uuid not null unique references network_economy.items(product_id)
);
create table network_economy.profile_assets (
 product_id uuid primary key references network_economy.items(product_id),
 manifest jsonb not null check (jsonb_typeof(manifest)='object')
);
create table network_economy.profile_showcases (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 selection jsonb not null check (jsonb_typeof(selection)='object'),
 published boolean not null default false
);
alter table network_economy.profile_layouts enable row level security;
alter table network_economy.profile_assets enable row level security;
alter table network_economy.profile_showcases enable row level security;
revoke all on network_economy.profile_layouts,network_economy.profile_assets,network_economy.profile_showcases from public,anon,authenticated;

with seed(key,name,description,rarity) as (values
 ('centerstage','CENTERSTAGE','A symmetrical stage with a large centered avatar.','common'),
 ('monolith','MONOLITH','Portrait artwork alongside a vertical identity panel.','rare'),
 ('off-kilter','OFF KILTER','Offset artwork and an asymmetric editorial grid.','rare'),
 ('immersion','IMMERSION','An environmental canvas with layered artwork.','legendary'),
 ('obsession','OBSESSION','An editorial gallery for games, accomplishments and collectibles.','legendary')
), products as (
 insert into public.shop_products(sku,name,description,currency_code,price,item_type,item_key)
 select 'PROFILE-LAYOUT-'||upper(key),name,description,'COIN',1,'cosmetic','profile-layout-'||key
 from seed returning id,item_key
), inventory as (
 insert into network_economy.items(product_id,rarity,category,acquisition,asset)
 select p.id,s.rarity,'profile-layout','market','/assets/profile/layout-study.svg'
 from products p join seed s on p.item_key='profile-layout-'||s.key
 returning product_id
)
insert into network_economy.profile_layouts(layout_key,product_id)
select s.key,p.id from products p join inventory i on i.product_id=p.id
join seed s on p.item_key='profile-layout-'||s.key;

create function network_economy.profile_slot(p_category text) returns boolean
language sql immutable set search_path='' as $$
 select p_category in ('profile-layout','avatar','avatar-frame','banner','profile-background','profile-theme',
   'profile-border','profile-ambient','profile-entrance','profile-foreground','nameplate','title','profile-badge')
$$;

create function network_economy.guard_profile_layout() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.category='profile-layout' and (new.context<>'network' or not exists (
   select from network_economy.profile_layouts l where l.product_id=new.product_id
 )) then raise exception 'This profile layout cannot be equipped'; end if;
 return new;
end $$;
create trigger validate_profile_layout before insert or update on network_economy.equipped
for each row execute function network_economy.guard_profile_layout();

create or replace function network_economy.catalog(p_user uuid,p_owned boolean) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(row) order by row.featured desc,row.created_at desc,row.name),'[]')
 from (
   select p.id,p.name,p.description,p.created_at,i.category,i.acquisition,i.featured,i.asset,i.preview,i.placeholder,
    i.collection_id,c.name as collection_name,r.id as rarity,r.name as rarity_name,r.color,
    coalesce(i.price_override,d.price) as price,l.layout_key,a.manifest,
    v.acquired_at, coalesce(v.item_metadata->>'network_source','legacy') as source,
    array(select destination from network_economy.compatibility where product_id=p.id order by destination) as games,
    array(select context from network_economy.equipped where user_id=p_user and product_id=p.id order by context) as equipped,
    i.prerequisite is null or exists(select from public.player_inventory q where q.user_id=p_user and q.product_id=i.prerequisite) as eligible
   from public.shop_products p join network_economy.items i on i.product_id=p.id
   join network_economy.rarities r on r.id=i.rarity
   left join network_economy.collections c on c.id=i.collection_id
   left join network_economy.prices d on d.category=i.category and d.rarity=i.rarity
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

create function public.network_profile_layouts_v1() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'key',l.layout_key,'name',p.name,
   'description',p.description,'rarity',r.id,'rarity_name',r.name,'color',r.color) order by l.layout_key),'[]')
 from network_economy.profile_layouts l join network_economy.items i on i.product_id=l.product_id
 join public.shop_products p on p.id=i.product_id join network_economy.rarities r on r.id=i.rarity
 where public.data_api_token_audience_allowed() or (
   current_setting('role',true)='anon' and coalesce(auth.jwt()->>'role','anon')='anon'
   and auth.jwt()->>'client_id' is null and auth.jwt()->>'sub' is null
 )
$$;

-- Resolve each explicitly chosen card against its authorized source on every read.
create function network_economy.resolve_showcases(actor uuid, selection jsonb, show_progress boolean)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(card) order by card.kind),'[]') from (
   select 'game' as kind,d.name as title,null::text as description,d.cover_url as asset
   from public.network_destination_catalog_v1 d where d.slug=selection->>'game'
      and d.availability not in ('disabled','private')
   union all
   select 'achievement',d.name,d.description,null from public.achievement_definitions d
   join public.player_achievements a on a.achievement_id=d.id
   where show_progress and d.active and a.user_id=actor and d.id::text=selection->>'achievement'
   union all
   select 'collectible',p.name,r.name,coalesce(i.preview,i.asset)
   from public.player_inventory v join network_economy.items i on i.product_id=v.product_id
   join public.shop_products p on p.id=i.product_id join network_economy.rarities r on r.id=i.rarity
   where v.user_id=actor and v.product_id::text=selection->>'collectible' and not i.placeholder
   union all
   select 'rep','REP '||(rep->>'level'),rep#>>'{rank,name}',null
   from network_economy.rep(actor) rep
   where show_progress and selection->'rep'='true'::jsonb
 ) card
$$;

create function public.network_profile_setup_v1() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=network_economy.member();
begin
 return coalesce((select jsonb_build_object('selection',s.selection,'published',s.published,
   'cards',network_economy.resolve_showcases(actor,s.selection,true))
   from network_economy.profile_showcases s where s.user_id=actor),
   '{"selection":{},"published":false,"cards":[]}'::jsonb);
end $$;

create function public.network_save_profile_v1(p_slots jsonb,p_showcases jsonb,p_published boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); item record; selection jsonb; changed jsonb;
begin
 perform network_economy.require_enabled();
 perform network_economy.lock_member(actor);
 if jsonb_typeof(p_slots) is distinct from 'object' or jsonb_typeof(p_showcases) is distinct from 'object'
    or p_published is null or length(p_slots::text)>2000 or length(p_showcases::text)>500 then
   raise exception 'Invalid profile settings';
 end if;
 if exists(select from jsonb_each(p_slots) e where not network_economy.profile_slot(e.key)
      or jsonb_typeof(e.value) not in ('string','null')) then raise exception 'Invalid profile equipment slot'; end if;
 if exists(select from jsonb_each(p_showcases) e where e.key not in ('game','achievement','collectible','rep')
   or (e.key='rep' and jsonb_typeof(e.value)<>'boolean')
   or (e.key<>'rep' and jsonb_typeof(e.value)<>'string')) then raise exception 'Invalid showcase selection'; end if;
 selection:=p_showcases - case when p_showcases->'rep'='false'::jsonb then 'rep' else '' end;
 -- Existing choices can disappear when a game or cosmetic is retired. The public
 -- resolver omits them, and an unchanged choice cannot block other equipment edits.
 select coalesce(jsonb_object_agg(e.key,e.value),'{}') into changed
 from jsonb_each(selection) e
 left join network_economy.profile_showcases prior on prior.user_id=actor
 where prior.selection->e.key is distinct from e.value;
 if (select count(*) from jsonb_object_keys(changed)) <>
    jsonb_array_length(network_economy.resolve_showcases(actor,changed,true)) then
   raise exception 'Select available games and accomplishments or cosmetics from your own account';
 end if;
 for item in select * from jsonb_each_text(p_slots) loop
   perform public.network_equip_v1('network',item.key,item.value::uuid);
 end loop;
 insert into network_economy.profile_showcases values(actor,selection,p_published)
 on conflict(user_id) do update set selection=excluded.selection,published=excluded.published;
end $$;

create or replace function public.network_profile_cosmetics_v1(p_players text[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); result jsonb;
begin
 if coalesce(cardinality(p_players),0)>100 then raise exception 'Limit profile lookups to 100 members'; end if;
 if not (select enabled from network_economy.settings) then return '{}'::jsonb; end if;
 select coalesce(jsonb_object_agg(p.player_id,jsonb_build_object(
  'rep',case when pref.show_progress or p.id=actor then network_economy.rep(p.id)-'xp'-'floor'-'next' end,
  'showcases',case when sh.published or p.id=actor then
    network_economy.resolve_showcases(p.id,sh.selection,coalesce(pref.show_progress,false) or p.id=actor) else '[]'::jsonb end,
  'items',coalesce((select jsonb_object_agg(eq.category,jsonb_build_object('name',prod.name,
    'asset',item.asset,'rarity',r.name,'color',r.color,'layout_key',l.layout_key,'manifest',a.manifest))
    from network_economy.equipped eq join network_economy.items item on item.product_id=eq.product_id
    join public.shop_products prod on prod.id=item.product_id join network_economy.rarities r on r.id=item.rarity
    left join network_economy.profile_assets a on a.product_id=item.product_id
    left join network_economy.profile_layouts l on l.product_id=item.product_id
    where eq.user_id=p.id and eq.context='network' and not item.placeholder
      and network_economy.profile_slot(eq.category)),'{}')
 )), '{}') into result
 from public.profiles p left join public.network_royalty_preferences pref on pref.user_id=p.id
 left join network_economy.profile_showcases sh on sh.user_id=p.id
 where p.player_id=any(p_players) and not exists(
   select from public.user_blocks b where (b.blocker=p.id and b.blocked=actor) or (b.blocker=actor and b.blocked=p.id));
 return result;
end $$;

create function public.network_admin_profile_manifest_v1(p_item uuid,p_manifest jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.admin(); v jsonb; f text;
begin
 if not exists(select from network_economy.items i where i.product_id=p_item and network_economy.profile_slot(i.category))
 then raise exception 'Select a registered profile cosmetic'; end if;
 if p_manifest->'version' is distinct from '1'::jsonb or jsonb_typeof(p_manifest->'variants') is distinct from 'array'
   or length(p_manifest::text)>16000 then raise exception 'Invalid profile manifest'; end if;
 if jsonb_array_length(p_manifest->'variants') not between 1 and 12 then raise exception 'Use 1–12 asset variants'; end if;
 for v in select value from jsonb_array_elements(p_manifest->'variants') loop
   if jsonb_typeof(v)<>'object' or coalesce(v->>'role','') not in
     ('wide','portrait','square','background','overlay','showcase','foreground','avatar','ring','nameplate','badge')
     or coalesce(v->>'kind','') not in ('image','animated-image','video','sprite','effect')
     or exists (select from jsonb_object_keys(v) k where k not in
       ('role','kind','src','fallback','alternate','layouts','focus','fit','shape','frames','fps','effect','scale','safe','dimensions','priority'))
     then raise exception 'Unsupported asset variant'; end if;
   foreach f in array array['src','fallback','alternate'] loop
     if v ? f and (jsonb_typeof(v->f)<>'string' or length(v->>f)>1500 or v->>f !~ '^(https://[^[:space:]]+|/assets/[a-zA-Z0-9/_.-]+)$')
       then raise exception 'Asset URLs must use HTTPS or /assets/'; end if;
   end loop;
   if v->>'kind'='effect' then
     if coalesce(v->>'effect','') not in ('haze','embers','illumination') then raise exception 'Unsupported effect'; end if;
   elsif not v ? 'src' or (v->>'kind' in ('animated-image','video','sprite') and not v ? 'fallback') then
     raise exception 'Motion assets require a source and a still fallback';
   end if;
   if (v ? 'fit' and coalesce(v->>'fit','') not in ('contain','cover'))
      or (v ? 'shape' and coalesce(v->>'shape','') not in ('circle','square'))
      or (v ? 'scale' and (jsonb_typeof(v->'scale')<>'number' or (v->>'scale')::numeric not between 1 and 1.2))
      or (v->>'kind'='sprite' and (coalesce(v->>'frames','') !~ '^([2-9]|[1-5][0-9]|60)$'
          or coalesce(v->>'fps','') !~ '^([1-9]|1[0-9]|2[0-4])$')) then raise exception 'Invalid crop or frame settings'; end if;
   foreach f in array array['focus','safe','layouts','dimensions'] loop
     if v ? f and jsonb_typeof(v->f)<>'array' then raise exception 'Invalid artwork dimensions'; end if;
   end loop;
   if (v ? 'focus' and (jsonb_array_length(v->'focus')<>2 or exists (
       select from jsonb_array_elements(v->'focus') n where jsonb_typeof(n)<>'number' or n::text::numeric not between 0 and 100)))
     or (v ? 'safe' and (jsonb_array_length(v->'safe')<>4 or exists (
       select from jsonb_array_elements(v->'safe') n where jsonb_typeof(n)<>'number' or n::text::numeric not between 0 and 45)))
     or (v ? 'dimensions' and (jsonb_array_length(v->'dimensions')<>2 or exists (
       select from jsonb_array_elements(v->'dimensions') n where n::text !~ '^[1-9][0-9]{0,3}$' or n::text::integer>4096)))
     or (v ? 'priority' and (v->'priority')::text !~ '^(0|[1-9][0-9]?)$')
     or (v ? 'layouts' and (jsonb_array_length(v->'layouts')>20 or exists (
       select from jsonb_array_elements_text(v->'layouts') k where k<>'original' and not exists
         (select from network_economy.profile_layouts l where l.layout_key=k))))
     then raise exception 'Invalid artwork coordinates or layout'; end if;
 end loop;
 insert into network_economy.profile_assets values(p_item,p_manifest)
 on conflict(product_id) do update set manifest=excluded.manifest;
 insert into public.audit_log(actor,action,target_type,target_id,metadata)
 values(actor,'profile.manifest_saved','cosmetic',p_item::text,jsonb_build_object('version',1));
end $$;

revoke all on function network_economy.profile_slot(text),network_economy.guard_profile_layout(),
 network_economy.resolve_showcases(uuid,jsonb,boolean) from public,anon,authenticated;
revoke all on function public.network_profile_layouts_v1(),public.network_profile_setup_v1(),
 public.network_save_profile_v1(jsonb,jsonb,boolean),public.network_admin_profile_manifest_v1(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.network_profile_layouts_v1() to anon,authenticated;
grant execute on function public.network_profile_setup_v1(),public.network_save_profile_v1(jsonb,jsonb,boolean),
 public.network_admin_profile_manifest_v1(uuid,jsonb) to authenticated;
