-- Add a standalone crown to Street Icons. Its existing ten-piece bundle keeps its original contents.
with product as (
  insert into public.shop_products(sku,name,description,currency_code,price,item_type,item_key)
  values ('DEGEN-DROP-HEAD-EXIT-SIGN-HALO','Exit Sign Halo','A chipped green EXIT arch on twin brass brackets. Frosted tubes trace the lettering.','COIN',2700,'cosmetic','degen-drop-head-exit-sign-halo')
  returning id
), listing as (
  insert into network_economy.items(product_id,rarity,category,acquisition,collection_id,price_override,asset,preview,published)
  select id,'degen','degen-accessory','market','degen-street-icons',2700,'/assets/degen/v3/drop-head-exit-sign-halo.glb','/assets/degen/v3/drop-head-exit-sign-halo.webp',true from product
  returning product_id
)
insert into network_economy.degen_parts(id,product_id,definition)
select 'drop-head-exit-sign-halo',product_id,'{"id":"drop-head-exit-sign-halo","name":"Exit Sign Halo","collection":"street-icons","kind":"accessory","slot":"head","rarity":"degen","tier":"Ø","description":"A chipped green EXIT arch on twin brass brackets. Frosted tubes trace the lettering.","model":"/assets/degen/v3/drop-head-exit-sign-halo.glb","preview":"/assets/degen/v3/drop-head-exit-sign-halo.webp","rig":"degen-rigid-v1","profile":"street","assetVersion":3,"materials":"embedded-pbr","unlock":"exchange","category":"head-crown","socket":"crown","fit":"universal","offset":[0,0,0],"excludes":[]}'::jsonb from listing;
