-- DEGEN uses the existing shop, wallet and inventory. This schema owns assembly metadata and loadouts.
create table network_economy.degen_parts (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  product_id uuid not null unique references network_economy.items(product_id),
  definition jsonb not null check (
    jsonb_typeof(definition) = 'object' and definition->>'id' is not distinct from id
    and definition->>'rig' is not distinct from 'degen-rigid-v1'
    and definition ?& array['kind','slot','model','profile','assetVersion']
    and definition->>'kind' in ('primary','accessory')
    and definition->>'slot' in ('head','arms','torso','legs','feet')
  )
);
create table network_economy.degen_loadouts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  slot smallint not null check (slot between 1 and 5),
  name text not null check (char_length(name) between 1 and 32),
  items jsonb not null check (jsonb_typeof(items) = 'object'),
  active boolean not null default false,
  revision integer not null default 1,
  primary key (user_id,slot)
);
create unique index degen_active_loadout on network_economy.degen_loadouts(user_id) where active;
alter table network_economy.degen_parts enable row level security;
alter table network_economy.degen_loadouts enable row level security;
revoke all on network_economy.degen_parts,network_economy.degen_loadouts from public,anon,authenticated;

create function network_economy.degen_owned(p_user uuid, p_items jsonb)
returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_object_agg(entry.key,entry.value),'{}'::jsonb)
  from jsonb_each_text(p_items) entry
  join network_economy.degen_parts part on part.id=entry.value
  join public.player_inventory inventory on inventory.product_id=part.product_id and inventory.user_id=p_user and inventory.quantity>0
  join network_economy.items cosmetic on cosmetic.product_id=part.product_id and not cosmetic.placeholder
  where entry.key=case part.definition->>'kind' when 'primary' then part.definition->>'slot' else part.definition->>'category' end
$$;

create function network_economy.degen_fits(p_items jsonb)
returns boolean language sql stable set search_path='' as $$
  with accessory as (
    select entry.key, part.definition d
    from jsonb_each_text(p_items) entry join network_economy.degen_parts part on part.id=entry.value
    where part.definition->>'kind'='accessory'
  )
  select p_items ?& array['head','arms','torso','legs','feet']
    and not exists (
      select from accessory a where
        not exists (
          select from network_economy.degen_parts host
          cross join lateral jsonb_array_elements(host.definition->'sockets') socket
          where host.id=p_items->>(a.d->>'slot') and socket->>'id'=a.d->>'socket'
            and (a.d->>'fit'='universal' or a.d->>'fit'=socket->>'fit')
        )
        or exists (
          select from accessory b where b.key<>a.key and (
            (a.d->'excludes') ? b.key or
            (a.d->>'slot'=b.d->>'slot' and a.d->>'socket'=b.d->>'socket')
          )
        )
    )
$$;

create function network_economy.degen_state(actor uuid)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('loadouts',coalesce(jsonb_agg(jsonb_build_object(
    'slot',l.slot,'name',l.name,'items',network_economy.degen_owned(actor,l.items),'active',l.active,'revision',l.revision
  ) order by l.slot),'[]'::jsonb))
  from network_economy.degen_loadouts l where l.user_id=actor
$$;

create function network_economy.guard_degen_equipped()
returns trigger language plpgsql set search_path='' as $$
begin
  if exists(select from network_economy.degen_parts where product_id=new.product_id) then
    raise exception 'Equip DEGEN components through the workshop';
  end if;
  return new;
end
$$;
create trigger guard_degen_equipped before insert or update on network_economy.equipped
  for each row execute function network_economy.guard_degen_equipped();

create function public.network_degen_loadouts_v1()
returns jsonb language sql stable security definer set search_path='' as $$
  select network_economy.degen_state(network_economy.member())
$$;

create function public.network_degen_claim_starter_v1()
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); entry record;
begin
  perform network_economy.require_enabled();
  perform network_economy.lock_member(actor);
  for entry in
    select part.product_id from network_economy.degen_parts part
    join network_economy.items item on item.product_id=part.product_id
    where definition->>'unlock'='starter' and item.acquisition='earned' and not item.placeholder
  loop
    perform network_economy.grant_item(actor,entry.product_id,'degen-starter',null);
  end loop;
end
$$;

create function public.network_degen_save_v1(p_slot integer,p_name text,p_items jsonb,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); actual integer;
begin
  perform network_economy.require_enabled();
  perform network_economy.lock_member(actor);
  if p_slot is null or p_slot not between 1 and 5 or p_name is null or char_length(btrim(p_name)) not between 1 and 32
    or p_revision is null or p_items is null or jsonb_typeof(p_items)<>'object' or octet_length(p_items::text)>4096 then
    raise exception 'Invalid DEGEN loadout';
  end if;
  select revision into actual from network_economy.degen_loadouts where user_id=actor and slot=p_slot;
  if p_revision<>coalesce(actual,0) then raise exception 'This loadout changed on another device. Reload the Workshop.'; end if;
  if p_items<>network_economy.degen_owned(actor,p_items) then raise exception 'A DEGEN item is unowned or assigned to the wrong slot'; end if;
  if not network_economy.degen_fits(p_items) then raise exception 'The build needs five body parts and compatible accessories'; end if;
  update network_economy.degen_loadouts set active=false where user_id=actor and active;
  insert into network_economy.degen_loadouts(user_id,slot,name,items,active)
  values(actor,p_slot,btrim(p_name),p_items,true)
  on conflict(user_id,slot) do update set name=excluded.name,items=excluded.items,active=true,
    revision=degen_loadouts.revision+1;
  return network_economy.degen_state(actor);
end
$$;

create function public.network_degen_portraits_v1(p_players text[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=network_economy.member();
begin
  if coalesce(cardinality(p_players),0)>100 then raise exception 'Limit DEGEN lookups to 100 players'; end if;
  if not (select enabled from network_economy.settings) then return '{}'::jsonb; end if;
  return (
    select coalesce(jsonb_object_agg(p.player_id,l.items->>'head'),'{}'::jsonb)
    from public.profiles p join network_economy.degen_loadouts l on l.user_id=p.id and l.active
    where p.player_id=any(p_players)
      and (network_economy.degen_owned(p.id,l.items) ?& array['head','arms','torso','legs','feet'])
      and not exists(select from public.user_blocks b
        where (b.blocker=p.id and b.blocked=actor) or (b.blocker=actor and b.blocked=p.id))
  );
end
$$;

revoke all on function network_economy.degen_owned(uuid,jsonb), network_economy.degen_fits(jsonb),
  network_economy.degen_state(uuid), network_economy.guard_degen_equipped() from public,anon,authenticated;
revoke all on function public.network_degen_loadouts_v1(), public.network_degen_claim_starter_v1(),
  public.network_degen_save_v1(integer,text,jsonb,integer), public.network_degen_portraits_v1(text[]) from public,anon,authenticated;
grant execute on function public.network_degen_loadouts_v1(), public.network_degen_claim_starter_v1(),
  public.network_degen_save_v1(integer,text,jsonb,integer), public.network_degen_portraits_v1(text[]) to authenticated;

-- Keep collectible avatars out of destination gameplay entitlements.
create or replace function network_economy.compatible(p_item uuid,p_context text) returns boolean
language sql stable set search_path='' as $$
  select (
    p_context='network' or not exists(select from network_economy.items i
      where i.product_id=p_item and (i.collection_id like 'degen-%' or i.category in ('degen-primary','degen-accessory')))
  ) and (
    not exists(select from network_economy.compatibility where product_id=p_item)
    or exists(select from network_economy.compatibility where product_id=p_item and destination=p_context)
  )
$$;
