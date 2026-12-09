insert into public.games(key,display_name,status) values ('guest-list','Guest Łist','development');
update public.network_destinations set game_key='guest-list' where slug='guest-list';
insert into public.destination_integrations(game_key) values ('guest-list');

create table public.guest_weapon_families (
 fighter_id text primary key, rig_id text unique not null, weapon_id text unique not null,
 display_name text not null, unique(fighter_id,weapon_id)
);
-- Generated from the game registry assets/signature-armory.json.
insert into public.guest_weapon_families values
 ('samoxic', 'gen2-sam', 'samoxic_lighter', 'FLASHPØINT'),
 ('kasshole', 'gen2-kass', 'kasshole_gloves', 'SILENT AUTHØRITY'),
 ('3eys', 'gen2-3eys', '3eys_dual_switchblades', 'DØUBLE TRØUBLE'),
 ('andu', 'gen2-andu', 'andu_pocket_watch', 'BØRROWED TIME'),
 ('greatlegs', 'gen2-greatlegs', 'greatlegs_footwear', 'KILLER HEELS'),
 ('highsmokezz', 'gen2-highsmokezz', 'highsmokezz_censer', 'LAST RITES'),
 ('john_wick', 'gen2-john-wick', 'john_wick_money_gun', 'CASH ØUT'),
 ('leda', 'gen2-leda', 'leda_bunny_gauntlets', 'BAD BUNNY'),
 ('noah_buddy', 'gen2-noah-buddy', 'noah_buddy_cards', 'DEAD HAND'),
 ('squeaky', 'gen2-squeaky', 'squeaky_venom_whip', 'FATAL ATTRACTIØN'),
 ('taytrash', 'gen2-taytrash', 'taytrash_baseball_bat', 'PRØPERTY DAMAGE'),
 ('wescoastin', 'gen2-wescoastin', 'wescoastin_dog_tags', 'UNLEASHED');

-- One stable entitlement per catalog entry, independent of art revisions.
create table public.guest_cosmetics (
 cosmetic_id text primary key check(cosmetic_id ~ '^[a-z0-9_]{1,80}$'),
 fighter_id text not null references public.guest_weapon_families,
 weapon_id text, slot text not null check(slot in ('character','weapon','vfx','bundle')),
 product_id uuid unique references public.shop_products on delete restrict,
 collection_id text not null, rarity text not null, display_name text not null,
 description text not null default '', is_default boolean not null default false check(not is_default or (product_id is null and slot<>'bundle')),
 compatibility text[] not null default '{}',
 foreign key(fighter_id,weapon_id) references public.guest_weapon_families(fighter_id,weapon_id),
 check((slot='weapon')=(weapon_id is not null))
);
create unique index guest_default_slot on public.guest_cosmetics(fighter_id,slot) where is_default;
create table public.guest_cosmetic_versions (
 cosmetic_id text references public.guest_cosmetics, asset_version integer check(asset_version>0),
 release_status text not null default 'draft' check(release_status in ('draft','reviewed','approved','published')),
 asset_manifest jsonb not null check(jsonb_typeof(asset_manifest)='object'),
 primary key(cosmetic_id,asset_version)
);
create view public.guest_armory_catalog with (security_invoker=true) as
 select distinct on (c.cosmetic_id) c.*,v.asset_version,v.asset_manifest
 from public.guest_cosmetics c join public.guest_cosmetic_versions v using(cosmetic_id)
 where v.release_status='published' order by c.cosmetic_id,v.asset_version desc;

create function public.guard_guest_version() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.release_status <> 'draft' then raise exception 'Import as draft first'; end if;
 elsif tg_op='DELETE' then
  if old.release_status in ('approved','published') then raise exception 'Approved revision is immutable'; end if;
  return old;
 else
  if (new.cosmetic_id,new.asset_version) is distinct from (old.cosmetic_id,old.asset_version)
   or (old.release_status in ('reviewed','approved','published') and new.asset_manifest<>old.asset_manifest)
   or (new.release_status<>old.release_status and (old.release_status,new.release_status) not in
    (('draft','reviewed'),('reviewed','approved'),('approved','published')))
   then raise exception 'Create a new revision or advance one review stage'; end if;
 end if;
 if new.release_status in ('approved','published') and (new.asset_manifest->>'development_only')::boolean then
  raise exception 'Development-only assets cannot be approved or published';
 end if;
 if new.release_status='published' and exists(select from public.guest_cosmetics where cosmetic_id=new.cosmetic_id and slot='bundle') then
  if jsonb_typeof(new.asset_manifest->'members') is distinct from 'array' or jsonb_array_length(new.asset_manifest->'members')=0
   or exists(select from jsonb_array_elements_text(new.asset_manifest->'members') m where not exists(
    select from public.guest_armory_catalog c where c.cosmetic_id=m.value and c.slot<>'bundle')) then
   raise exception 'Bundle members must already be published';
  end if;
 end if;
 return new;
end $$;
create trigger guard_guest_version before insert or update or delete on public.guest_cosmetic_versions
 for each row execute function public.guard_guest_version();

create unique index guest_product_key on public.shop_products(item_key) where game_key='guest-list';
create function public.guard_guest_product() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and old.game_key='guest-list' and
   (old.item_key,old.game_key) is distinct from (new.item_key,new.game_key) then raise exception 'Immutable Armory product'; end if;
 if new.game_key='guest-list' and (new.per_user_limit is distinct from 1 or
   (new.active and not exists(select 1 from public.guest_armory_catalog c
    where c.product_id=new.id and c.cosmetic_id=new.item_key))) then
  raise exception 'Armory products require a single entitlement and a published matching cosmetic before activation';
 end if;
 if new.game_key='guest-list' and new.active then
  if exists(select from public.guest_armory_catalog c where c.product_id=new.id and c.slot='bundle') then
   new.item_metadata=jsonb_set(new.item_metadata,'{guest_members}',(
    select c.asset_manifest->'members' from public.guest_armory_catalog c where c.product_id=new.id));
  else new.item_metadata=new.item_metadata-'guest_members';
  end if;
 end if;
 return new;
end $$;
create trigger guard_guest_product before insert or update on public.shop_products
 for each row execute function public.guard_guest_product();

create table public.guest_loadouts (
 user_id uuid references auth.users on delete cascade, fighter_id text references public.guest_weapon_families,
 slot text check(slot in ('character','weapon','vfx')), cosmetic_id text not null references public.guest_cosmetics,
 primary key(user_id,fighter_id,slot)
);
alter table public.guest_loadouts enable row level security;
alter table public.guest_cosmetics enable row level security;
alter table public.guest_cosmetic_versions enable row level security;
alter table public.guest_weapon_families enable row level security;
create policy guest_family_read on public.guest_weapon_families for select using(true);
create policy guest_revision_read on public.guest_cosmetic_versions for select using(release_status='published');
create policy guest_catalog_read on public.guest_cosmetics for select using(exists(
 select from public.guest_cosmetic_versions v where v.cosmetic_id=guest_cosmetics.cosmetic_id and v.release_status='published'));
create policy guest_loadout_read on public.guest_loadouts for select using(user_id=auth.uid());
revoke all on public.guest_loadouts,public.guest_cosmetics,public.guest_cosmetic_versions,public.guest_weapon_families from public,anon,authenticated;
grant select on public.guest_weapon_families,public.guest_armory_catalog,public.guest_cosmetics,public.guest_cosmetic_versions to anon,authenticated;
grant select on public.guest_loadouts to authenticated;

-- A bundle grants its listed catalog items through the existing purchase entitlement.
create view public.guest_owned_cosmetics with (security_invoker=true) as
 select i.user_id,c.cosmetic_id from public.player_inventory i join public.guest_cosmetics c
 on c.product_id=i.product_id and c.cosmetic_id=i.item_key where i.game_key='guest-list'
 union
 select i.user_id,m.value from public.player_inventory i join public.guest_cosmetics b
 on b.product_id=i.product_id and b.cosmetic_id=i.item_key and b.slot='bundle'
 cross join lateral jsonb_array_elements_text(i.item_metadata->'guest_members') m
 where i.game_key='guest-list';
grant select on public.guest_owned_cosmetics to authenticated;

create function public.guard_guest_catalog() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.cosmetic_id,old.fighter_id,old.slot,old.weapon_id,old.product_id)
  is distinct from (new.cosmetic_id,new.fighter_id,new.slot,new.weapon_id,new.product_id) then
  raise exception 'Catalog identity and entitlement are immutable';
 end if;
 if exists(select from unnest(new.compatibility) target where not exists(select from public.guest_weapon_families f where f.fighter_id=target))
  or (new.fighter_id='wescoastin' and new.slot='weapon' and cardinality(new.compatibility)>0) then
  raise exception 'Invalid compatible fighter or companion package';
 end if;
 if new.product_id is not null and not exists(select from public.shop_products p
  where p.id=new.product_id and p.game_key='guest-list' and p.item_key=new.cosmetic_id) then
  raise exception 'Create the matching inactive Guest List product first';
 end if;
 return new;
end $$;
create trigger guard_guest_catalog before insert or update on public.guest_cosmetics
 for each row execute function public.guard_guest_catalog();

create function public.equip_guest_cosmetic(p_fighter text,p_slot text,p_cosmetic text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if not public.data_api_token_audience_allowed() or actor is null or p_slot not in ('character','weapon','vfx') or not exists(
  select from public.guest_weapon_families where fighter_id=p_fighter) then raise exception 'Invalid loadout'; end if;
 if p_cosmetic is null then
  delete from public.guest_loadouts where user_id=actor and fighter_id=p_fighter and slot=p_slot;
  return;
 end if;
 if not exists(select from public.guest_armory_catalog c where c.cosmetic_id=p_cosmetic and (c.fighter_id=p_fighter or p_fighter=any(c.compatibility))
  and c.slot=p_slot and (c.product_id is null or exists(select from public.guest_owned_cosmetics i
   where i.user_id=actor and i.cosmetic_id=c.cosmetic_id))) then
  raise exception 'Cosmetic unavailable, incompatible or unowned'; end if;
 insert into public.guest_loadouts values(actor,p_fighter,p_slot,p_cosmetic)
 on conflict(user_id,fighter_id,slot) do update set cosmetic_id=excluded.cosmetic_id;
end $$;
revoke all on function public.equip_guest_cosmetic(text,text,text) from public,anon;
grant execute on function public.equip_guest_cosmetic(text,text,text) to authenticated;

-- Destination gateway reads only the renderable appearance for the linked local player.
create function public.guest_match_appearance(p_player text,p_rig text) returns jsonb
language sql stable security definer set search_path='' as $$
 with choices as (
  select distinct on (c.slot) c.slot,c.cosmetic_id,c.display_name,c.asset_manifest
  from public.guest_armory_catalog c join public.guest_weapon_families f on f.fighter_id=c.fighter_id or f.fighter_id=any(c.compatibility)
  left join public.game_links g on g.game_key='guest-list' and g.external_player_id=p_player
  left join public.guest_loadouts l on l.user_id=g.user_id and l.cosmetic_id=c.cosmetic_id and l.fighter_id=f.fighter_id and l.slot=c.slot
  where f.rig_id=p_rig and ((c.is_default and c.fighter_id=f.fighter_id) or (l.user_id is not null and (c.product_id is null or exists(
   select from public.guest_owned_cosmetics i where i.user_id=g.user_id and i.cosmetic_id=c.cosmetic_id))))
  order by c.slot,(l.user_id is not null) desc
 )
 select coalesce(jsonb_object_agg(slot,jsonb_build_object('id',cosmetic_id,'name',display_name,'manifest',asset_manifest)),'{}') from choices
$$;
revoke all on function public.guest_match_appearance(text,text) from public,anon,authenticated;
grant execute on function public.guest_match_appearance(text,text) to service_role;

do $$
declare relation text;
begin
 foreach relation in array array['guest_cosmetics','guest_cosmetic_versions','guest_weapon_families','guest_loadouts'] loop
  execute format('create policy oauth_id_token_audience_guard on public.%I as restrictive for all to anon,authenticated
   using(public.data_api_token_audience_allowed()) with check(public.data_api_token_audience_allowed())',relation);
 end loop;
end $$;

create function public.guest_purchase_entitlement_guard() returns trigger language plpgsql set search_path='' as $$
declare cosmetic text;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
 select cosmetic_id into strict cosmetic from public.guest_armory_catalog where product_id=new.product_id;
 if exists(select from public.guest_owned_cosmetics where user_id=new.user_id and cosmetic_id=cosmetic) then
  raise exception 'Armory entitlement already owned';
 end if;
 return new;
end $$;
create trigger guest_purchase_entitlement_guard before insert on public.shop_purchases
 for each row when (new.game_key='guest-list') execute function public.guest_purchase_entitlement_guard();

create function public.guard_guest_family() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' or (old.fighter_id,old.rig_id,old.weapon_id) is distinct from (new.fighter_id,new.rig_id,new.weapon_id) then
  raise exception 'Signature family identity is permanent';
 end if;
 return new;
end $$;
create trigger guard_guest_family before update or delete on public.guest_weapon_families
 for each row execute function public.guard_guest_family();
