-- Revise the launch collection assets in place. Product IDs and equip keys stay stable.
with revised as (
  update network_economy.degen_parts
  set definition = definition || jsonb_build_object(
    'assetVersion', 2,
    'model', '/assets/degen/v2/' || id || '.glb',
    'preview', '/assets/degen/v2/' || id || '.webp'
  )
  where definition->>'assetVersion' = '1'
    and definition->>'model' = '/assets/degen/v1/' || id || '.glb'
    and id in (
      '01-head-static-wraith',
      '01-head-dead-frequency',
      '01-arms-dead-air-sleeves',
      '01-arms-copper-cuff',
      '01-torso-signal-bomber',
      '01-torso-signal-pack',
      '01-legs-concrete-cargos',
      '01-legs-utility-pouch',
      '01-feet-grave-runners',
      '01-feet-lucky-bolt',
      '02-head-vanta-riot',
      '02-head-night-visor',
      '02-arms-riot-sleeves',
      '02-arms-voltage-watch',
      '02-torso-midnight-vest',
      '02-torso-crossbody-rig',
      '02-legs-rift-trousers',
      '02-legs-drop-chain',
      '02-feet-alley-stompers',
      '02-feet-violet-tag',
      '03-head-muckjaw',
      '03-head-scrap-antenna',
      '03-arms-scrap-claws',
      '03-arms-hazard-band',
      '03-torso-hazard-shell',
      '03-torso-sludge-cell',
      '03-legs-junkyard-shorts',
      '03-legs-scrap-case',
      '03-feet-swamp-crushers',
      '03-feet-fang-charm'
    )
  returning id, product_id
)
update network_economy.items item
set asset = case when item.asset = '/assets/degen/v1/' || revised.id || '.glb'
      then '/assets/degen/v2/' || revised.id || '.glb' else item.asset end,
    preview = case when item.preview = '/assets/degen/v1/' || revised.id || '.webp'
      then '/assets/degen/v2/' || revised.id || '.webp' else item.preview end
from revised
where item.product_id = revised.product_id;

-- Existing offers keep their pricing, prerequisites and publication state.
update network_economy.items item
set asset = case when item.asset like '/assets/degen/v1/%.webp'
      then replace(item.asset, '/assets/degen/v1/', '/assets/degen/v2/') else item.asset end,
    preview = case when item.preview like '/assets/degen/v1/%.webp'
      then replace(item.preview, '/assets/degen/v1/', '/assets/degen/v2/') else item.preview end
from public.shop_products product
where item.product_id = product.id and item.category = 'bundle' and product.game_key is null
  and product.sku in ('DEGEN-SET-STREET-ICONS', 'DEGEN-SET-LITTLE-MENACES');

update network_economy.rarities set name = 'DeØen' where id = 'degen' and name = 'DEGEN';
update network_economy.ranks set name = 'CERTIFIED DeØen' where min_level = 50 and name = 'CERTIFIED DEGEN';
