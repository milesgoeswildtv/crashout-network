// Emit the purchase products, Workshop definitions and exact set grants for one catalog wave.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { plans } from './catalog.mjs';
import { dropPrices, dropSetPrice } from '../drop-prices.mjs';
const opening = new Set(['coat-check','loaded-dice','house-always-wins']);
const wave = process.argv[2];
assert(['opening','remaining'].includes(wave));
const catalog=JSON.parse(await readFile('src/degen/catalog.json','utf8'));
const pieces=catalog.items.filter(i=>i.assetVersion===4 && opening.has(i.collection)===(wave==='opening'));
const sets=catalog.collections.filter(s=>pieces.some(i=>i.collection===s.id));
const q=s=>"'"+s.replaceAll("'","''")+"'";
if(wave==='remaining'){
  const earlier=catalog.items.filter(i=>i.kind==='primary'&&(i.assetVersion<4||opening.has(i.collection)));
  const sockets=earlier.map(i=>({id:i.id,sockets:i.sockets}));
  console.log(`update network_economy.degen_parts p set definition=jsonb_set(p.definition,'{sockets}',s.sockets)
    from jsonb_to_recordset(${q(JSON.stringify(sockets))}::jsonb) as s(id text,sockets jsonb)
    where p.id=s.id and p.definition->>'kind'='primary';`);
}
for(const set of sets){
  const items=pieces.filter(i=>i.collection===set.id);
  console.log(`insert into network_economy.collections(id,name) values (${q('degen-'+set.id)},${q(set.name)});`);
  const offers=items.map(i=>({sku:'DEGEN-'+i.id.toUpperCase(),name:i.name,description:i.description,rarity:i.rarity,
    category:'degen-'+i.kind, price:dropPrices[i.tier][i.kind], asset:i.model, preview:i.preview, definition:i}));
  const members=set.setItems.map(id=>items.find(i=>i.id===id));
  if(members.length)offers.push({sku:'DEGEN-SET-'+set.id.toUpperCase(),name:set.name+' Complete Set',description:set.description,
    rarity:set.rarity,category:'bundle',price:dropSetPrice(members),asset:set.poster,preview:set.poster,members:set.setItems});
  for(const o of offers)assert.equal(o.price,Number(plans.find(row=>row.sku===o.sku).coin_price));
  // One SQL statement per collection. The returned IDs connect each grant to its public product.
  console.log(`with stock as (
    select * from jsonb_to_recordset(${q(JSON.stringify(offers))}::jsonb)
    as o(sku text,name text,description text,rarity text,category text,price integer,asset text,preview text,definition jsonb,members jsonb)
  ), products as (
    insert into public.shop_products(sku,name,description,currency_code,price,item_type,item_key,item_metadata)
    select sku,name,description,'COIN',price,case when category='bundle' then 'bundle' else 'cosmetic' end,lower(sku),case when category='bundle' then '{"completion_price":"proportional"}'::jsonb else '{}'::jsonb end from stock
    returning id,sku
  ), listings as (
    insert into network_economy.items(product_id,rarity,category,acquisition,collection_id,price_override,asset,preview,published)
    select p.id,o.rarity,o.category,'market',${q('degen-'+set.id)},o.price,o.asset,o.preview,true from stock o join products p using(sku)
    returning product_id
  ), parts as (
    insert into network_economy.degen_parts(id,product_id,definition)
    select o.definition->>'id',p.id,o.definition from stock o join products p using(sku)
    join listings l on l.product_id=p.id where o.definition is not null returning id,product_id
  )
  insert into network_economy.bundle_members(bundle,member)
  select p.id,part.product_id from stock o join products p using(sku)
  join listings l on l.product_id=p.id cross join lateral jsonb_array_elements_text(o.members) m(id)
  join parts part on part.id=m.id;`);
}
