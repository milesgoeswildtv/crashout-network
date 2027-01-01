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
  ready boolean not null default false,
  signup_from timestamptz not null default now()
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
    and part.definition->>'kind'='primary' and part.definition->>'tier'='Ð'
    and part.definition->>'unlock'='starter-original' and part.definition->>'assetVersion'='5'
    and item.category='degen-primary' and item.collection_id='degen-'||s.id
    and item.asset='/assets/degen/v5/'||part.id||'.glb'
    and item.asset=part.definition->>'model'
    and item.acquisition='market' and not item.placeholder and item.published
    and product.game_key is null and product.item_type='cosmetic'
    and product.currency_code='COIN' and not product.active
$$;

create function network_economy.degen_starter_choices(actor uuid)
returns text[] language sql stable set search_path='' as $$
  select coalesce(array_agg(s.id order by s.id),'{}'::text[])
  from network_economy.degen_starter_sets s
  where (select enabled from network_economy.settings)
    and exists(select from auth.users u where u.id=actor and u.created_at>=s.signup_from)
    and (select count(*) from network_economy.degen_starter_products(s.id))=5
$$;

create or replace function network_economy.degen_state(actor uuid)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('loadouts',coalesce(jsonb_agg(jsonb_build_object(
    'slot',l.slot,'name',l.name,'items',network_economy.degen_owned(actor,l.items),'active',l.active,'revision',l.revision
  ) order by l.slot),'[]'::jsonb), 'starterOriginals', jsonb_build_object(
    'choices',network_economy.degen_starter_choices(actor),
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
  choices:=network_economy.degen_starter_choices(actor);
  if cardinality(choices)<>3 or p_set is null or not p_set=any(choices) then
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

revoke all on function network_economy.degen_starter_products(text),network_economy.degen_starter_choices(uuid)
  from public,anon,authenticated;
revoke all on function public.network_degen_choose_original_v2(text),public.network_degen_equip_original_v2()
  from public,anon,authenticated;
grant execute on function public.network_degen_choose_original_v2(text),public.network_degen_equip_original_v2()
  to authenticated;

-- These stable SKUs are available through the unified Exchange. The same product
-- IDs are used for purchases and for the one-time free starter selection.
do $release$
declare
  release jsonb := $catalogue$
{"items":[{"id":"starter-no-change-head","name":"Side Hustle","slot":"head","collection":"no-change","kind":"primary","tier":"Ð","rarity":"common","description":"A sideways grin under dark curls and a worn orange sweatband.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"crown","bone":"head","position":[0,0.65,0],"fit":"no-change"},{"id":"temple","bone":"head","position":[-0.223,0.38,0.06],"rotation":[0,-0.83,0],"fit":"universal"},{"id":"bridge","bone":"head","position":[0,0.34,0.202],"rotation":[0,0,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-no-change-head.glb","preview":"/assets/degen/v5/starter-no-change-head.webp"},{"id":"starter-no-change-arms","name":"Odd Sleeves","slot":"arms","collection":"no-change","kind":"primary","tier":"Ð","rarity":"common","description":"Asymmetric striped knit sleeves with brown fingerless gloves.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"wrist","bone":"hand.R","position":[0,0.025,0],"fit":"universal"},{"id":"forearm","bone":"forearm.R","position":[-0.058,-0.133,0.071],"rotation":[0,-0.45,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-no-change-arms.glb","preview":"/assets/degen/v5/starter-no-change-arms.webp"},{"id":"starter-no-change-torso","name":"Rugby Relic","slot":"torso","collection":"no-change","kind":"primary","tier":"Ð","rarity":"common","description":"A thrifted rugby knit with an oversize cream collar and stitched patch.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"back","bone":"torso","position":[0,0.34,-0.18],"fit":"universal"},{"id":"lapel","bone":"torso","position":[0.151,0.4,0.14],"rotation":[0,0.31,0],"fit":"universal"},{"id":"chest","bone":"torso","position":[-0.074,0.257,0.16],"rotation":[0,-0.15,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-no-change-torso.glb","preview":"/assets/degen/v5/starter-no-change-torso.webp"},{"id":"starter-no-change-legs","name":"Pocket Change","slot":"legs","collection":"no-change","kind":"primary","tier":"Ð","rarity":"common","description":"Roomy, tobacco-brown cargo trousers with wheat-colored trim and a reclaimed patch.","profile":"street","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"thigh","bone":"thigh.L","position":[0.115,-0.16,0.03],"fit":"universal"},{"id":"belt","bone":"hips","position":[0.133,0.015,0.125],"rotation":[0,0.32,0],"fit":"universal"},{"id":"shin","bone":"shin.L","position":[0.03,-0.146,0.096],"rotation":[0,0.18,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-no-change-legs.glb","preview":"/assets/degen/v5/starter-no-change-legs.webp"},{"id":"starter-no-change-feet","name":"Hard Miles","slot":"feet","collection":"no-change","kind":"primary","tier":"Ð","rarity":"common","description":"Brown platform high-tops with wheat accents and dark rubber tread.","profile":"street","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"ankle","bone":"foot.R","position":[-0.07,-0.015,0.063],"fit":"universal"},{"id":"lace","bone":"foot.R","position":[0,-0.008,0.149],"rotation":[0,0,0],"fit":"universal"},{"id":"heel","bone":"foot.R","position":[0,-0.071,-0.129],"rotation":[0,3.141592653589793,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-no-change-feet.glb","preview":"/assets/degen/v5/starter-no-change-feet.webp"},{"id":"starter-pavement-possum-head","name":"Road Rage","slot":"head","collection":"pavement-possum","kind":"primary","tier":"Ð","rarity":"common","description":"A feral opossum sculpt with oversized ears, coarse fur and a toothy muzzle.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"crown","bone":"head","position":[0,0.65,0],"fit":"pavement-possum"},{"id":"temple","bone":"head","position":[-0.223,0.38,0.06],"rotation":[0,-0.83,0],"fit":"universal"},{"id":"bridge","bone":"head","position":[0,0.34,0.202],"rotation":[0,0,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-pavement-possum-head.glb","preview":"/assets/degen/v5/starter-pavement-possum-head.webp"},{"id":"starter-pavement-possum-arms","name":"Claw Shift","slot":"arms","collection":"pavement-possum","kind":"primary","tier":"Ð","rarity":"common","description":"Road-worn navy sleeves that end in articulated animal paws.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"wrist","bone":"hand.R","position":[0,0.025,0],"fit":"universal"},{"id":"forearm","bone":"forearm.R","position":[-0.058,-0.133,0.071],"rotation":[0,-0.45,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-pavement-possum-arms.glb","preview":"/assets/degen/v5/starter-pavement-possum-arms.webp"},{"id":"starter-pavement-possum-torso","name":"Night Shift","slot":"torso","collection":"pavement-possum","kind":"primary","tier":"Ð","rarity":"common","description":"A scuffed orange work vest with reflective bands and layered pockets.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"back","bone":"torso","position":[0,0.34,-0.18],"fit":"universal"},{"id":"lapel","bone":"torso","position":[0.151,0.4,0.14],"rotation":[0,0.31,0],"fit":"universal"},{"id":"chest","bone":"torso","position":[-0.074,0.257,0.16],"rotation":[0,-0.15,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-pavement-possum-torso.glb","preview":"/assets/degen/v5/starter-pavement-possum-torso.webp"},{"id":"starter-pavement-possum-legs","name":"Road Scraps","slot":"legs","collection":"pavement-possum","kind":"primary","tier":"Ð","rarity":"common","description":"Patched carpenter shorts with exposed fur and workwear stitching.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"thigh","bone":"thigh.L","position":[0.115,-0.16,0.03],"fit":"universal"},{"id":"belt","bone":"hips","position":[0.133,0.015,0.125],"rotation":[0,0.32,0],"fit":"universal"},{"id":"shin","bone":"shin.L","position":[0.03,-0.146,0.096],"rotation":[0,0.18,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-pavement-possum-legs.glb","preview":"/assets/degen/v5/starter-pavement-possum-legs.webp"},{"id":"starter-pavement-possum-feet","name":"Hazard Stompers","slot":"feet","collection":"pavement-possum","kind":"primary","tier":"Ð","rarity":"common","description":"Heavy work boots with orange laces and rugged tread.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"ankle","bone":"foot.R","position":[-0.07,-0.015,0.063],"fit":"universal"},{"id":"lace","bone":"foot.R","position":[0,-0.008,0.149],"rotation":[0,0,0],"fit":"universal"},{"id":"heel","bone":"foot.R","position":[0,-0.071,-0.129],"rotation":[0,3.141592653589793,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-pavement-possum-feet.glb","preview":"/assets/degen/v5/starter-pavement-possum-feet.webp"},{"id":"starter-mold-money-head","name":"Spore Jaw","slot":"head","collection":"mold-money","kind":"primary","tier":"Ð","rarity":"common","description":"An irregular oyster mushroom cap with gills, dark eyes and a crooked grin.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"crown","bone":"head","position":[0,0.65,0],"fit":"mold-money"},{"id":"temple","bone":"head","position":[-0.223,0.38,0.06],"rotation":[0,-0.83,0],"fit":"universal"},{"id":"bridge","bone":"head","position":[0,0.34,0.202],"rotation":[0,0,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-mold-money-head.glb","preview":"/assets/degen/v5/starter-mold-money-head.webp"},{"id":"starter-mold-money-arms","name":"Root Access","slot":"arms","collection":"mold-money","kind":"primary","tier":"Ð","rarity":"common","description":"Olive sleeves with lime cuffs and articulated root hands.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"wrist","bone":"hand.R","position":[0,0.025,0],"fit":"universal"},{"id":"forearm","bone":"forearm.R","position":[-0.058,-0.133,0.071],"rotation":[0,-0.45,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-mold-money-arms.glb","preview":"/assets/degen/v5/starter-mold-money-arms.webp"},{"id":"starter-mold-money-torso","name":"Acid Rain","slot":"torso","collection":"mold-money","kind":"primary","tier":"Ð","rarity":"common","description":"A burgundy vest with distressed seams and a lime-trimmed collar.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"back","bone":"torso","position":[0,0.34,-0.18],"fit":"universal"},{"id":"lapel","bone":"torso","position":[0.151,0.4,0.14],"rotation":[0,0.31,0],"fit":"universal"},{"id":"chest","bone":"torso","position":[-0.074,0.257,0.16],"rotation":[0,-0.15,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-mold-money-torso.glb","preview":"/assets/degen/v5/starter-mold-money-torso.webp"},{"id":"starter-mold-money-legs","name":"Rot Pockets","slot":"legs","collection":"mold-money","kind":"primary","tier":"Ð","rarity":"common","description":"Dark utility shorts with exposed mushroom stalks.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"thigh","bone":"thigh.L","position":[0.115,-0.16,0.03],"fit":"universal"},{"id":"belt","bone":"hips","position":[0.133,0.015,0.125],"rotation":[0,0.32,0],"fit":"universal"},{"id":"shin","bone":"shin.L","position":[0.03,-0.146,0.096],"rotation":[0,0.18,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-mold-money-legs.glb","preview":"/assets/degen/v5/starter-mold-money-legs.webp"},{"id":"starter-mold-money-feet","name":"Spore Stompers","slot":"feet","collection":"mold-money","kind":"primary","tier":"Ð","rarity":"common","description":"Industrial clogs with plum soles and lime heel hardware.","profile":"standard","rig":"degen-rigid-v1","assetVersion":5,"runtimeProfile":"launch-hf","materials":"embedded-pbr","unlock":"starter-original","sockets":[{"id":"ankle","bone":"foot.R","position":[-0.07,-0.015,0.063],"fit":"universal"},{"id":"lace","bone":"foot.R","position":[0,-0.008,0.149],"rotation":[0,0,0],"fit":"universal"},{"id":"heel","bone":"foot.R","position":[0,-0.071,-0.129],"rotation":[0,3.141592653589793,0],"fit":"universal"}],"model":"/assets/degen/v5/starter-mold-money-feet.glb","preview":"/assets/degen/v5/starter-mold-money-feet.webp"}],"collections":[{"id":"no-change","name":"NØ CHANGE","character":"Side Hustle","number":"01","color":"#da9257","rarity":"common","description":"Reclaimed rugby knit, tobacco cargos and scuffed platform high-tops.","poster":"/assets/degen/v5/no-change.webp","basePoster":"/assets/degen/v5/no-change.webp","setItems":["starter-no-change-head","starter-no-change-arms","starter-no-change-torso","starter-no-change-legs","starter-no-change-feet"]},{"id":"pavement-possum","name":"PAVEMENT PØSSUM","character":"Road Rage","number":"04","color":"#f39a54","rarity":"common","description":"A feral opossum in road-worn high-vis, carpenter shorts and black stomper boots.","poster":"/assets/degen/v5/pavement-possum.webp","basePoster":"/assets/degen/v5/pavement-possum.webp","setItems":["starter-pavement-possum-head","starter-pavement-possum-arms","starter-pavement-possum-torso","starter-pavement-possum-legs","starter-pavement-possum-feet"]},{"id":"mold-money","name":"MØLD MØNEY","character":"Spore Jaw","number":"05","color":"#c0c76a","rarity":"common","description":"An oyster mushroom cluster in reclaimed burgundy vinyl, lime trim and garden clogs.","poster":"/assets/degen/v5/mold-money.webp","basePoster":"/assets/degen/v5/mold-money.webp","setItems":["starter-mold-money-head","starter-mold-money-arms","starter-mold-money-torso","starter-mold-money-legs","starter-mold-money-feet"]}]}
$catalogue$::jsonb;
  part jsonb;
  outfit jsonb;
  outfit_id text;
  sku text;
  product uuid;
begin
  for outfit in select value from jsonb_array_elements(release->'collections') loop
    insert into network_economy.collections(id,name)
    values('degen-'||(outfit->>'id'),outfit->>'name');
  end loop;

  for part in select value from jsonb_array_elements(release->'items') loop
    sku := 'DEGEN-'||upper(part->>'id');
    insert into public.shop_products(sku,name,description,currency_code,price,item_type,item_key,active)
    values(sku,part->>'name',part->>'description','COIN',500,'cosmetic',lower(sku),false)
    returning id into product;

    insert into network_economy.items(product_id,rarity,category,acquisition,collection_id,price_override,asset,preview,published)
    values(product,'common','degen-primary','market','degen-'||(part->>'collection'),500,part->>'model',part->>'preview',true);

    insert into network_economy.degen_parts(id,product_id,definition)
    values(part->>'id',product,part);
  end loop;

  for outfit in select value from jsonb_array_elements(release->'collections') loop
    outfit_id := outfit->>'id';
    sku := 'DEGEN-SET-'||upper(outfit_id);
    insert into public.shop_products(sku,name,description,currency_code,price,item_type,item_key,item_metadata,active)
    values(sku,outfit->>'name',outfit->>'description','COIN',2000,'bundle',lower(sku),'{"completion_price":"proportional"}',false)
    returning id into product;

    insert into network_economy.items(product_id,rarity,category,acquisition,collection_id,price_override,asset,preview,published)
    values(product,'common','bundle','market','degen-'||outfit_id,2000,outfit->>'poster',outfit->>'poster',true);

    insert into network_economy.bundle_members(bundle,member)
    select product, d.product_id
    from network_economy.degen_starter_sets s
    cross join lateral jsonb_each_text(s.parts) v
    join network_economy.degen_parts d on d.id=v.value and d.definition->>'slot'=v.key
      and d.definition->>'collection'=outfit_id
    where s.id=outfit_id;

    update network_economy.degen_starter_sets set ready=true where id=outfit_id
      and network_economy.degen_fits(parts);
    if (select count(*) from network_economy.degen_starter_products(outfit_id))<>5
       or (select count(*) from network_economy.bundle_members m where m.bundle=product)<>5 then
      raise exception 'Starter set % is missing a compatible piece', outfit_id;
    end if;
  end loop;
end
$release$;
