-- The approved Starter Originals share the same inventory and active loadout as every DeØen.
-- Keep all five ordinary save slots available even when an existing player claims a starter.
alter table network_economy.degen_loadouts drop constraint degen_loadouts_slot_check;
alter table network_economy.degen_loadouts add constraint degen_loadouts_slot_check check (slot between 1 and 6);

create table network_economy.degen_starter_sets (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,41}$'),
  name text not null check (char_length(name) between 1 and 32),
  parts jsonb not null check (
    jsonb_typeof(parts)='object' and parts ?& array['head','arms','torso','legs','feet']
    and parts - array['head','arms','torso','legs','feet'] = '{}'::jsonb
  ),
  ready boolean not null default false
);

create table network_economy.degen_starter_claims (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  set_id text not null references network_economy.degen_starter_sets(id),
  claimed_at timestamptz not null default now()
);

alter table network_economy.degen_starter_sets enable row level security;
alter table network_economy.degen_starter_claims enable row level security;
revoke all on network_economy.degen_starter_sets,network_economy.degen_starter_claims from public,anon,authenticated;

insert into network_economy.degen_starter_sets (id,name,parts) values
 ('no-change','NØ CHANGE','{"head":"starter-no-change-head","arms":"starter-no-change-arms","torso":"starter-no-change-torso","legs":"starter-no-change-legs","feet":"starter-no-change-feet"}'),
 ('hand-me-down','HAND-ME-DØWN','{"head":"starter-hand-me-down-head","arms":"starter-hand-me-down-arms","torso":"starter-hand-me-down-torso","legs":"starter-hand-me-down-legs","feet":"starter-hand-me-down-feet"}'),
 ('couch-surfer','CØUCH SURFER','{"head":"starter-couch-surfer-head","arms":"starter-couch-surfer-arms","torso":"starter-couch-surfer-torso","legs":"starter-couch-surfer-legs","feet":"starter-couch-surfer-feet"}'),
 ('pavement-possum','PAVEMENT PØSSUM','{"head":"starter-pavement-possum-head","arms":"starter-pavement-possum-arms","torso":"starter-pavement-possum-torso","legs":"starter-pavement-possum-legs","feet":"starter-pavement-possum-feet"}'),
 ('mold-money','MØLD MØNEY','{"head":"starter-mold-money-head","arms":"starter-mold-money-arms","torso":"starter-mold-money-torso","legs":"starter-mold-money-legs","feet":"starter-mold-money-feet"}');

create function network_economy.degen_starter_products(p_set text)
returns table (product_id uuid)
language sql stable set search_path='' as $$
  select part.product_id from network_economy.degen_starter_sets s
  cross join lateral jsonb_each_text(s.parts) slot
  join network_economy.degen_parts part on part.id=slot.value
  join network_economy.items item on item.product_id=part.product_id
  join public.shop_products product on product.id=part.product_id
  where s.id=p_set and s.ready
    and part.definition->>'slot'=slot.key and part.definition->>'collection'=s.id
    and part.definition->>'kind'='primary' and part.definition->>'tier'='Ø'
    and part.definition->>'unlock'='starter-original' and part.definition->>'assetVersion'='5'
    and item.category='degen-primary' and item.collection_id='degen-'||s.id
    and item.asset='/assets/degen/v5/'||part.id||'.glb'
    and item.asset=part.definition->>'model'
    and item.acquisition='earned' and not item.placeholder and not item.published
    and product.game_key is null and product.item_type='cosmetic'
    and product.currency_code='COIN' and not product.active
$$;

create function network_economy.degen_starter_choices()
returns text[] language sql stable set search_path='' as $$
  select coalesce(array_agg(s.id order by s.id),'{}'::text[])
  from network_economy.degen_starter_sets s
  where (select enabled from network_economy.settings)
    and (select count(*) from network_economy.degen_starter_products(s.id))=5
$$;

create or replace function network_economy.degen_state(actor uuid)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('loadouts',coalesce(jsonb_agg(jsonb_build_object(
    'slot',l.slot,'name',l.name,'items',network_economy.degen_owned(actor,l.items),'active',l.active,'revision',l.revision
  ) order by l.slot),'[]'::jsonb), 'starterOriginals', jsonb_build_object(
    'choices',network_economy.degen_starter_choices(),
    'selected',(select c.set_id from network_economy.degen_starter_claims c where c.user_id=actor)
  ))
  from network_economy.degen_loadouts l where l.user_id=actor
$$;

create function public.network_degen_choose_original_v2(p_set text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=network_economy.member();
  choices text[];
  selected network_economy.degen_starter_sets%rowtype;
  claim_id uuid;
  member uuid;
  products uuid[];
begin
  perform network_economy.lock_member(actor);
  if exists(select from network_economy.degen_starter_claims where user_id=actor) then
    return network_economy.degen_state(actor);
  end if;
  perform network_economy.require_enabled();
  choices:=network_economy.degen_starter_choices();
  if cardinality(choices)<>5 or p_set is null or not p_set=any(choices) then
    raise exception 'The Starter Originals selection is unavailable';
  end if;

  select * into strict selected from network_economy.degen_starter_sets where id=p_set;
  select array_agg(product_id order by product_id) into products from network_economy.degen_starter_products(p_set);
  if coalesce(cardinality(products),0)<>5 or not network_economy.degen_fits(selected.parts) then
    raise exception 'The selected Original has an invalid loadout';
  end if;
  insert into network_economy.degen_starter_claims (user_id,set_id) values (actor,p_set) returning id into claim_id;
  foreach member in array products loop
    perform network_economy.grant_item(actor,member,'degen-starter',claim_id);
  end loop;
  if network_economy.degen_owned(actor,selected.parts) is distinct from selected.parts then
    raise exception 'The selected Original could not be granted';
  end if;

  update network_economy.degen_loadouts set active=false where user_id=actor and active;
  insert into network_economy.degen_loadouts (user_id,slot,name,items,active)
  values (actor,6,selected.name,selected.parts,true);
  return network_economy.degen_state(actor);
end
$$;

create function public.network_degen_equip_original_v2()
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); original jsonb;
begin
  perform network_economy.require_enabled();
  perform network_economy.lock_member(actor);
  select items into original from network_economy.degen_loadouts
    where user_id=actor and slot=6 and exists(select from network_economy.degen_starter_claims where user_id=actor);
  if original is null or original<>network_economy.degen_owned(actor,original) or not network_economy.degen_fits(original) then
    raise exception 'The Original loadout cannot be equipped';
  end if;
  update network_economy.degen_loadouts set active=false where user_id=actor and active and slot<>6;
  update network_economy.degen_loadouts set active=true where user_id=actor and slot=6 and not active;
  return network_economy.degen_state(actor);
end
$$;

revoke all on function network_economy.degen_starter_products(text),network_economy.degen_starter_choices()
  from public,anon,authenticated;
revoke all on function public.network_degen_choose_original_v2(text),public.network_degen_equip_original_v2()
  from public,anon,authenticated;
grant execute on function public.network_degen_choose_original_v2(text),public.network_degen_equip_original_v2()
  to authenticated;
