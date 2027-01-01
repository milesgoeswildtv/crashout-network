import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import catalog from '../../../src/degen/catalog.json' with { type: 'json' };

const [first, next] = process.argv.slice(2).map(x => resolve(x));
assert(first && next, 'Pass the unpacked First 15 and Next 30 reference folders');
const a = JSON.parse(await readFile(join(first, 'manifest.json')));
const b = JSON.parse(await readFile(join(next, 'manifest.json')));
const base = new Map(catalog.items.map(item => [item.id, item]));
const palettes = {
  'coat-check': ['#b19978', '#2a2018', 'Tobacco wool, tarnished brass and a coat nobody came back for.'],
  'loaded-dice': ['#ad704f', '#2d1817', 'Oxblood varsity layers, cast ivory and a face that took the bet personally.'],
  'house-always-wins': ['#ab794a', '#30191e', 'An exposed roulette mechanism, antique brass and ruined velvet.'],
  'block-boss': ['#839bad', '#1e242b', 'Distressed indigo, concrete platforms and a chrome grin.'],
  'panic-mode': ['#c67b45', '#2b201a', 'Emergency orange, industrial hardware and an optical aperture.'],
  'bassline-bastard': ['#ab89c6', '#262133', 'A physical speaker chassis inside an iridescent, torn silhouette.'],
  'doll-damage': ['#cc889e', '#321e2a', 'Candy vinyl, shredded layers and a mechanical heart.'],
  'moth-mami': ['#b3a184', '#29231e', 'Nocturnal textures, four eyes and an antennae silhouette.'],
  'junkyard-dog': ['#9da3a0', '#272b29', 'A mechanical jaw, exposed engine parts and repurposed industrial steel.'],
};
const opening = [['coat-check', '01-Coat-Check'], ['loaded-dice', '02-Loaded-Dice'], ['house-always-wins', '03-House-Always-Wins']]
  .map(([id, folder]) => ({ id, name: catalog.collections.find(collection => collection.id === id).name,
    hero: '02-APPROVED-ART/' + folder + '/01-approved-hero.png', wave: 1 }));
const art = 'public/art/deoen-launch';
await mkdir(art, { recursive: true });
const launch = [];
for (const [root, manifest, entries] of [[first, a, opening], [next, b, b.collections]]) {
  for (const collection of entries) {
    const [accent, surface, description] = palettes[collection.id];
    const hero = join(root, collection.hero);
    await sharp(hero).resize({ width: 1120, height: 1400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 }).toFile(join(art, collection.id + '.webp'));
    await sharp(hero).resize({ width: 570, height: 760, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 79 }).toFile(join(art, collection.id + '-card.webp'));
    const pieces = [];
    for (const piece of manifest.items.filter(item => item.collection === collection.id)) {
      const id = piece.id ?? piece.id_proposed;
      assert(!piece.id || base.get(id)?.slot === piece.slot, 'Existing slot identity changed');
      for (const view of piece.input_files) {
        const file = await readFile(join(root, view.path));
        assert.equal(createHash('sha256').update(file).digest('hex'), view.sha256);
      }
      await sharp(join(root, piece.input_files[0].path)).resize(460, 460, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 83 }).toFile(join(art, id + '.webp'));
      pieces.push({ id, name: piece.name, slot: piece.slot, description: piece.design_notes });
    }
    assert.equal(pieces.length, 5);
    launch.push({ id: collection.id, name: collection.name, wave: collection.wave, accent, surface, description, pieces });
  }
}
assert.equal(launch.length, 9);
assert.equal(new Set(launch.flatMap(collection => collection.pieces.map(piece => piece.id))).size, 45);
await writeFile('src/degen/launch/reference.json', JSON.stringify(launch, null, 2) + '\n');
