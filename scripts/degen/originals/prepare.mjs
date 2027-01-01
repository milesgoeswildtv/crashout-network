import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import sharp from 'sharp';
import legacy from '../../../src/degen/catalog.json' with { type: 'json' };
import standard from '../../../src/degen/standard.json' with { type: 'json' };
import collections from '../../../src/degen/originals/collections.json' with { type: 'json' };

const [inputPath, workspacePath] = process.argv.slice(2);
assert(inputPath && workspacePath, 'Usage: prepare.mjs UNPACKED_REVISION_2 WORKSPACE');
const input = resolve(inputPath);
const workspace = resolve(workspacePath);
const manifest = JSON.parse(await readFile(join(input, 'manifest.json')));
assert.equal(manifest.schema_version, 2);
assert.equal(manifest.items.length, 25);
assert.equal(manifest.collections.length, 5);

const review = join(workspace, 'review');
const ledger = join(workspace, 'ledger');
await mkdir(review, { recursive: true, mode: 0o700 });
await mkdir(ledger, { recursive: true, mode: 0o700 });
const template = new Map(legacy.items.filter(item => item.collection === 'coat-check').map(item => [item.slot, item]));
const existing = new Set(legacy.items.filter(item => item.unlock !== 'starter-original').map(item => item.id));
const items = [];
const sets = [];
const jobs = [];
function source(path) {
  const file = resolve(input, path);
  assert(file.startsWith(input + sep), 'Reference must be inside the verified pack');
  return file;
}

for (const [index, collection] of collections.entries()) {
  const approved = manifest.collections.find(set => set.id_proposed === collection.id);
  assert(approved && approved.name === collection.name && approved.starter && approved.price_coin === 0);
  assert.deepEqual(collection.pieces.map(piece => piece.slot), standard.slots);
  await sharp(source(approved.hero)).resize({ height: 1200, width: 980, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 89 }).toFile(join(review, collection.id + '-hero.webp'));
  await sharp(source(approved.hero)).resize({ height: 420, width: 340, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 }).toFile(join(review, collection.id + '-card.webp'));
  const poster = '/assets/degen/v5/' + collection.id + '.webp';
  sets.push({ id: collection.id, name: collection.name, character: collection.pieces[0].name,
    number: String(index + 1).padStart(2, '0'), color: collection.accent, rarity: 'common',
    description: collection.description, poster, basePoster: poster, setItems: collection.pieces.map(piece => piece.id) });
  for (const piece of collection.pieces) {
    const check = manifest.items.find(row => row.id_proposed === piece.id);
    assert(check && check.name_proposed === piece.name && check.slot === piece.slot && check.collection === collection.id);
    assert(check.starter_only && check.generation_route === 'image_to_3d');
    assert.deepEqual(check.expected_segments, standard.segments[piece.slot]);
    assert.equal(check.input_files.length, 1);
    const ref = check.input_files[0];
    assert(ref.path.startsWith('01-MESHY-INPUTS/') && ref.path.endsWith('/01-PRIMARY.png'));
    const file = source(ref.path);
    const bytes = await readFile(file);
    assert.equal(bytes.length, ref.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), ref.sha256);
    assert(!existing.has(piece.id), 'Starter ID collides with an existing cosmetic');
    const url = '/assets/degen/v5/' + piece.id;
    items.push({ ...piece, collection: collection.id, kind: 'primary', tier: 'Ð', rarity: 'common',
      description: check.design_notes, profile: 'standard', rig: standard.rig, assetVersion: 5,
      runtimeProfile: 'launch-hf', materials: 'embedded-pbr', unlock: 'starter-original',
      sockets: template.get(piece.slot).sockets.map(socket => ({
        ...socket, fit: socket.id === 'crown' ? collection.id : socket.fit,
      })), model: url + '.glb', preview: url + '.webp' });
    jobs.push({ id: piece.id, wave: index < 3 ? 'original-15' : 'additional-10', path: ref.path,
      inputSha256: ref.sha256, inputBytes: ref.bytes, paired: check.paired_module, expectedSegments: check.expected_segments });
  }
}

const output = (path, value) => writeFile(path, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
await output(join(workspace, 'starter-catalog.json'), { items, collections: sets });
await output(join(ledger, 'plan.json'), {
  revision: 2, route: 'image_to_3d', maximumCredits: 875, maximumOriginalCredits: 525,
  maximumAddedCredits: 350, quotedCreditsPerModule: 35,
  settings: { ai_model: 'meshy-7.5', geometry_resolution: '4k', texture_model: 'meshy-7',
    should_texture: true, enable_pbr: true, should_remesh: false, add_low_poly: false, topology: 'triangle' },
  jobs,
});
console.log('Verified', items.length, 'exact source images and prepared', sets.length, 'isolated set previews.');
