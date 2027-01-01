import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { launchCollections, launchItems } from './registry.mjs';

const root = resolve(process.argv[2]);
const art = join(root, 'staging-models');
await mkdir(art, { recursive: true });
const candidates = [];
for (const item of launchItems) {
  const dir = join(root, 'runtime', item.id);
  try {
    const status = JSON.parse(await readFile(join(dir, 'status.json')));
    if (status.stage !== 'fit-exported' || status.textureTransfer !== 'preserved-source-uvs' || !status.metrics.withinBudget) continue;
    await copyFile(join(dir, item.id + '.webp'), join(art, item.id + '.webp'));
    await copyFile(join(dir, item.id + '-fit.webp'), join(art, item.id + '-fit.webp'));
    await copyFile(join(dir, item.id + '.glb'), join(art, item.id + '.glb'));
    candidates.push({ ...item, model: '/assets/degen/review-v5/' + item.id + '.glb',
      preview: '/assets/degen/review-v5/' + item.id + '.webp' });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
const ids = new Set(candidates.map(item => item.id));
const collections = [];
for (const collection of launchCollections) if (collection.setItems.every(id => ids.has(id))) {
  const poster = collection.id + '.webp';
  await copyFile(join(root, 'evidence', collection.id + '-hero.webp'), join(art, poster));
  collections.push({ ...collection, poster: '/assets/degen/review-v5/' + poster, basePoster: '/assets/degen/review-v5/' + poster });
}
const manifest = 'src/degen/launch/staging.generated.json';
await writeFile(manifest + '.temporary', JSON.stringify({ items: candidates, collections }, null, 2) + '\n');
await rename(manifest + '.temporary', manifest);
console.log(JSON.stringify({ candidates: candidates.length, outfits: collections.length, storage: 'private staging only' }));
