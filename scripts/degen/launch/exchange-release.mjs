import assert from 'node:assert/strict';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { launchCollections, launchItems } from './registry.mjs';
import legacy from '../../../src/degen/catalog.json' with { type: 'json' };

const root = resolve(process.argv[2]);
const approvedPath = process.argv[3];
const out = join(root, 'exchange');
await mkdir(out, { recursive: true });
const legacyParts = new Set(legacy.items.map(part => part.id));
const livePartIds = launchItems.map(item => item.id);
const liveSetIds = launchCollections.map(set => 'degen-' + set.id);
const originalSets = new Set(legacy.collections.map(set => set.id));
const sku = id => 'DEGEN-' + id.toUpperCase();
const hash = data => createHash('sha256').update(data).digest('hex');
const definition = JSON.stringify({ items: launchItems, sets: launchCollections });
const quote = value => "'" + String(value).replaceAll("'", "''") + "'";
const rows = values => values.map(row => '(' + row.map(quote).join(',') + ')').join(',\n');
const oldMerchandise = legacy.items.filter(item => item.unlock === 'exchange' && !livePartIds.includes(item.id)).map(item => item.id);
const oldSets = legacy.collections.filter(set => !liveSetIds.includes('degen-' + set.id) &&
  set.setItems.length && set.setItems.every(id => legacy.items.find(item => item.id === id)?.unlock === 'exchange')).map(set => sku('set-' + set.id));

if (!approvedPath) {
  await writeFile(join(out, 'offer-index.json'), JSON.stringify({
    sourceHash: hash(definition), pieces: launchItems.map(i => ({ id: i.id, sku: sku(i.id), rarity: 'rare', tier: 'A', price: 1300 })),
    sets: launchCollections.map(s => ({ id: s.id, sku: sku('set-' + s.id), rarity: 'rare', tier: 'A', price: 5200,
      separatePrice: 6500, discount: '20%', members: s.setItems })), proposedRetirements: oldMerchandise, proposedBundleRetirements: oldSets,
  }, null, 2));
  await writeFile(join(out, 'retired-loadout-audit.sql'), `-- Aggregate impact only. This query applies no inventory or loadout changes.
with retired(id) as (values ${oldMerchandise.map(id => '(' + quote(id) + ')').join(',')}),
affected as (
  select l.user_id,l.slot,l.active,
    network_economy.degen_owned(l.user_id,l.items)=l.items and network_economy.degen_fits(l.items) as still_usable
  from network_economy.degen_loadouts l
  where exists(select from jsonb_each_text(l.items) slot join retired r on r.id=slot.value)
)
select count(*) as affected_saved_loadouts,
       count(*) filter(where active) as affected_active_loadouts,
       count(*) filter(where still_usable) as still_usable,
       count(*) filter(where not still_usable) as requires_review
from affected;
`);
  console.log('Wrote private offer index. An approved release manifest is required to emit activation SQL.');
  process.exit(0);
}
const approved = JSON.parse(await readFile(resolve(approvedPath)));
assert.equal(approved.sourceHash, hash(definition), 'Launch catalogue changed after review');
assert(approved.reviewer && approved.approvedAt, 'Explicit release approval required');
const neutral = JSON.parse(await readFile(join(root, 'evidence', 'launch-desktop.json')));
assert(neutral.neutral.tested === 59049 && neutral.neutral.failures === 0, 'Neutral test gate has unresolved launch failures');
assert.equal(approved.qaHash, hash(await readFile(join(root, 'evidence', 'launch-desktop.json'))), 'QA changed after review');
assert.equal(neutral.pose.complete, 9, 'All nine sets must run through pose QA');
const poseIssues = neutral.pose.checks.filter(test => test.gaps.length).length;
const accessoryIssues = neutral.pose.accessories.filter(test => !test.boundsOverlap).length;
if (poseIssues || accessoryIssues) {
  assert(approved.fitDisposition?.poseIssues === poseIssues && approved.fitDisposition?.accessoryIssues === accessoryIssues &&
    approved.fitDisposition?.explanation?.trim(), 'Resolve or explicitly review every reported pose and accessory finding');
}
const motionReport = await readFile(join(root, 'evidence', 'mechanical-clearance.json'));
assert.equal(approved.motionHash, hash(motionReport), 'Motion contact evidence changed after review');
const exactMotion = JSON.parse(motionReport);
assert.equal(Object.keys(exactMotion.results).length, 7, 'All seven moving mechanisms need sampled contact results');
assert(Object.values(exactMotion.results).every(clips => clips.length && clips.every(clip => !clip.error && clip.samples > 0)));
const contacts = Object.values(exactMotion.results).flat().reduce((total, clip) => total + clip.contacts.length, 0);
if (contacts) {
  assert(approved.motionDisposition?.contacts === contacts && approved.motionDisposition?.explanation?.trim(),
    'Resolve or explicitly review the sampled mechanical contacts');
}
assert.equal(Object.keys(approved.assets).length, 45, 'All 45 modules need asset approval');
for (const item of launchItems) {
  const dir = join(root, 'runtime', item.id);
  const result = JSON.parse(await readFile(join(dir, 'status.json')));
  assert(result.stage === 'fit-exported' && result.textureTransfer === 'preserved-source-uvs' && result.fit.motionConfigured, 'Missing required runtime or motion: ' + item.id);
  assert.equal(hash(await readFile(join(dir, item.id + '.glb'))), approved.assets[item.id]?.glb, 'Approved GLB changed: ' + item.id);
  assert.equal(hash(await readFile(join(dir, item.id + '.webp'))), approved.assets[item.id]?.preview, 'Approved preview changed: ' + item.id);
  assert.equal(hash(await readFile(join(dir, item.id + '-fit.webp'))), approved.assets[item.id]?.tile, 'Approved fit tile changed: ' + item.id);
}
// Keep the approved design notes intact and use product copy that fits the shop field.
const productDescriptions = {
  'drop-arms-sleeve-claims': 'Asymmetric tobacco wool and distressed leather sleeves, finished with brass claim-ticket loops, wrist wraps and a fingerless glove.',
  'drop-head-snake-eyes': 'An aged vinyl sneer with ivory dice lodged in the eye socket and cheek, sculpted spikes, a narrowed stare and recessed black pips.',
  'drop-torso-zero-hour': 'A roulette mechanism built into the body, with a spinning brass rotor, captive ivory ball, exposed gearing and torn oxblood velvet.',
};
const releaseItems = launchItems.map(item => ({ ...item, description: productDescriptions[item.id] ?? item.description }));
assert(releaseItems.every(item => [...item.description].length <= 500), 'A public product description exceeds the shop limit');
const pieceData = releaseItems.map(item => [item.id, sku(item.id), item.collection, legacyParts.has(item.id) ? 'existing' : 'new', JSON.stringify(item)]);
const setData = launchCollections.map(set => [set.id, sku('set-' + set.id), set.name, set.description, set.poster,
  originalSets.has(set.id) ? 'existing' : 'new']);
const memberData = launchCollections.flatMap(set => set.setItems.map(id => [set.id, id]));
const sql = `begin;

create temporary table launch_part(id text primary key,sku text,collection text,origin text,definition jsonb) on commit drop;
insert into launch_part select id,sku,collection,origin,definition::jsonb from (values
${rows(pieceData)}
) v(id,sku,collection,origin,definition);
create temporary table launch_set(id text primary key,sku text,name text,description text,poster text,origin text) on commit drop;
insert into launch_set values
${rows(setData)};
create temporary table launch_member(collection text,part text,primary key(collection,part)) on commit drop;
insert into launch_member values
${rows(memberData)};

do $launch$
begin
  if (select count(*) from launch_part where origin='existing')<>15 or
     (select count(*) from launch_part where origin='new')<>30 or
     (select count(*) from launch_set)<>9 or
     (select count(*) from launch_member)<>45 then
    raise exception 'Unexpected launch catalogue size';
  end if;
  if exists(select from launch_part l
      left join network_economy.degen_parts d on d.id=l.id
      left join public.shop_products p on p.id=d.product_id and p.sku=l.sku and p.game_key is null
      where (l.origin='existing' and (p.id is null or d.definition->>'slot' is distinct from l.definition->>'slot'
        or d.definition->>'collection' is distinct from l.collection))
      or (l.origin='new' and (d.id is not null or exists(select from public.shop_products n where n.sku=l.sku)))) then
    raise exception 'A launch cosmetic identity differs from the registered SKU and slot';
  end if;
  if exists(select from launch_set l where (l.origin='existing') <>
      exists(select from public.shop_products p where p.sku=l.sku and p.game_key is null and p.item_type='bundle')) then
    raise exception 'A launch bundle SKU conflicts with the registered product';
  end if;
  if exists(select from launch_set l join public.shop_products p on p.sku=l.sku and p.game_key is null
      where l.origin='existing' and (
        (select count(*) from network_economy.bundle_members b where b.bundle=p.id)<>5 or
        exists(select from launch_member m
          join network_economy.degen_parts d on d.id=m.part
          where m.collection=l.id and not exists (select from network_economy.bundle_members b where b.bundle=p.id and b.member=d.product_id))
      )) then raise exception 'An existing bundle has different owned members'; end if;
end
$launch$;

insert into network_economy.collections(id,name)
select 'degen-'||id,name from launch_set on conflict(id) do update set name=excluded.name;
-- NetwØrk publishes through network_economy.items. These products stay inactive in the game shop.
insert into public.shop_products(sku,name,description,currency_code,price,item_type,item_key,active)
select sku,definition->>'name',definition->>'description','COIN',1300,'cosmetic',lower(sku),false
from launch_part where origin='new';
insert into public.shop_products(sku,name,description,currency_code,price,item_type,item_key,item_metadata,active)
select sku,name,description,'COIN',5200,'bundle',lower(sku),'{"completion_price":"proportional"}'::jsonb,false
from launch_set where origin='new';

update public.shop_products p set name=l.definition->>'name',description=l.definition->>'description',price=1300,active=false
from launch_part l where p.sku=l.sku and p.game_key is null and l.origin='existing';
update public.shop_products p set name=l.name,description=l.description,price=5200,active=false,
 item_metadata=coalesce(p.item_metadata,'{}'::jsonb)||'{"completion_price":"proportional"}'::jsonb
from launch_set l where p.sku=l.sku and p.game_key is null and l.origin='existing';

insert into network_economy.items(product_id,rarity,category,acquisition,collection_id,price_override,asset,preview,published)
select p.id,'rare','degen-primary','market','degen-'||l.collection,1300,l.definition->>'model',l.definition->>'preview',true
from launch_part l join public.shop_products p on p.sku=l.sku and p.game_key is null where l.origin='new';
insert into network_economy.items(product_id,rarity,category,acquisition,collection_id,price_override,asset,preview,published)
select p.id,'rare','bundle','market','degen-'||l.id,5200,l.poster,l.poster,true
from launch_set l join public.shop_products p on p.sku=l.sku and p.game_key is null where l.origin='new';

update network_economy.items i set rarity='rare',price_override=1300,asset=l.definition->>'model',preview=l.definition->>'preview',
 published=true,featured=false
from launch_part l join network_economy.degen_parts d on d.id=l.id
where i.product_id=d.product_id and i.acquisition='market' and l.origin='existing';
update network_economy.items i set rarity='rare',price_override=5200,asset=l.poster,preview=l.poster,published=true,featured=false
from launch_set l join public.shop_products p on p.sku=l.sku and p.game_key is null
where i.product_id=p.id and i.acquisition='market' and l.origin='existing';

update network_economy.degen_parts d set definition=l.definition
from launch_part l where d.id=l.id and l.origin='existing';
insert into network_economy.degen_parts(id,product_id,definition)
select l.id,p.id,l.definition from launch_part l
join public.shop_products p on p.sku=l.sku and p.game_key is null where l.origin='new';
insert into network_economy.bundle_members(bundle,member)
select p.id,d.product_id from launch_member m
join launch_set l on l.id=m.collection and l.origin='new'
join public.shop_products p on p.sku=l.sku and p.game_key is null
join network_economy.degen_parts d on d.id=m.part;

create temporary table launch_retired(product_id uuid primary key) on commit drop;
insert into launch_retired select d.product_id from network_economy.degen_parts d
join network_economy.items i using(product_id)
where i.acquisition='market' and d.id in (${oldMerchandise.map(quote).join(', ')});
insert into launch_retired select p.id from public.shop_products p join network_economy.items i on i.product_id=p.id
where p.game_key is null and p.item_type='bundle' and i.acquisition='market' and p.sku in (${oldSets.map(quote).join(', ')})
on conflict do nothing;
update network_economy.items i set published=false,featured=false from launch_retired r where i.product_id=r.product_id;
update public.shop_products p set active=false from launch_retired r where p.id=r.product_id;
-- Owned retired parts remain registered. degen_owned and degen_fits still validate saved builds.
commit;
`;
const directory = join(out, 'approved-assets');
await mkdir(directory);
const versioned = join(directory, 'public/assets/degen/v5');
await mkdir(versioned, { recursive: true });
for (const item of launchItems) for (const suffix of ['.glb', '.webp', '-fit.webp']) {
  await copyFile(join(root, 'runtime', item.id, item.id + suffix), join(versioned, item.id + suffix));
}
for (const set of launchCollections) {
  const poster = await readFile(join(root, 'evidence', set.id + '-hero.webp'));
  assert.equal(hash(poster), approved.posters?.[set.id], 'Approved set poster changed: ' + set.id);
  await writeFile(join(versioned, set.id + '.webp'), poster);
}
function merge(existing, incoming) {
  return [...new Map([...existing, ...incoming].map(entry => [entry.id, entry])).values()];
}
const nextCatalogue = { items: merge(legacy.items, releaseItems), collections: merge(legacy.collections, launchCollections) };
await writeFile(join(directory, 'catalog.json'), JSON.stringify(nextCatalogue, null, 2) + '\n');
await writeFile(join(directory, 'portraits.json'), JSON.stringify(Object.fromEntries(nextCatalogue.items
  .filter(item => item.kind === 'primary' && item.slot === 'head').map(item => [item.id, { name: item.name, preview: item.preview }])), null, 2) + '\n');
await writeFile(join(directory, 'production.json'), JSON.stringify({
  readyParts: livePartIds, approvedCollections: launchCollections.map(collection => collection.id),
}, null, 2) + '\n');
await writeFile(join(out, 'activate-reviewed-launch.sql'), sql, { flag: 'wx' });
console.log('Wrote guarded Exchange activation SQL for the explicitly approved release.');
