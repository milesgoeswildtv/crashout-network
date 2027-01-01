import { dropPrices } from './drop-prices.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export const standard = JSON.parse(await readFile('src/degen/standard.json', 'utf8'));

export function readGlb(buffer) {
  assert.equal(buffer.toString('ascii', 0, 4), 'glTF');
  assert.equal(buffer.readUInt32LE(4), 2);
  assert.equal(buffer.readUInt32LE(8), buffer.length);
  assert.equal(buffer.toString('ascii', 16, 20), 'JSON');
  return JSON.parse(buffer.toString('utf8', 20, 20 + buffer.readUInt32LE(12)));
}

const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const token = (value, max = 48) => text(value, max) && /^[a-z0-9][a-z0-9-]+$/.test(value);
const vector = (value, max) => Array.isArray(value) && value.length === 3 &&
  value.every(element => Number.isFinite(element) && Math.abs(element) <= max);
const bones = Object.values(standard.segments).flat();
const rarities = ['common', 'rare', 'legendary', 'degen'];

export async function validate(catalog) {
  const ids = new Set(), collections = new Set();
  assert(Array.isArray(catalog.collections) && Array.isArray(catalog.items));
  for (const collection of catalog.collections) {
    assert(token(collection.id, 42) && !collections.has(collection.id), 'Invalid or duplicate collection ID');
    assert(text(collection.name, 80) && text(collection.character, 80) && text(collection.description, 500)
      && /^#[0-9a-f]{6}$/i.test(collection.color) && rarities.includes(collection.rarity));
    for (const path of [collection.poster, collection.basePoster].filter(Boolean)) {
      assert(/^\/assets\/degen\/v[1-9]\d*\/[a-z0-9-]+\.webp$/.test(path));
      await readFile('public' + path);
    }
    assert(collection.poster, 'Collections require a poster');
    collections.add(collection.id);
  }
  for (const item of catalog.items) {
    assert(token(item.id, 80) && !ids.has(item.id), 'Invalid or duplicated item ID: ' + item.id);
    ids.add(item.id);
    assert(text(item.name, 80) && text(item.description, 500) && collections.has(item.collection) && rarities.includes(item.rarity));
    assert(item.tier === undefined || Object.hasOwn(dropPrices, item.tier), 'Unknown Exchange tier');
    assert(standard.slots.includes(item.slot) && ['primary','accessory'].includes(item.kind));
    assert(item.rig === standard.rig && Object.hasOwn(standard.profiles, item.profile));
    assert(item.materials === 'embedded-pbr' && ['starter', 'starter-original', 'exchange', 'earned'].includes(item.unlock));
    if (item.unlock === 'starter-original') assert(item.kind === 'primary' && item.tier === 'Ø' &&
      item.runtimeProfile === 'launch-hf' && item.id.startsWith('starter-'), 'Invalid Starter Original');
    assert(Number.isInteger(item.assetVersion) && item.assetVersion > 0);
    const path = '/assets/degen/v' + item.assetVersion + '/' + item.id;
    assert.equal(item.model, path + '.glb');
    assert.equal(item.preview, path + '.webp');
    await readFile('public' + item.preview);
    if (item.kind === 'primary') {
      const sockets = new Set();
      assert(Array.isArray(item.sockets));
      for (const socket of item.sockets) {
        assert(token(socket.id) && !sockets.has(socket.id) && token(socket.fit) && bones.includes(socket.bone));
        assert(standard.segments[item.slot].includes(socket.bone), 'Socket must follow its owning segment');
        assert(vector(socket.position, 1) && (socket.rotation === undefined || vector(socket.rotation, Math.PI)), 'Invalid socket position');
        sockets.add(socket.id);
      }
    } else {
      assert(token(item.category) && !standard.slots.includes(item.category) && token(item.socket) && token(item.fit) && vector(item.offset, .15) && (item.rotation === undefined || vector(item.rotation, Math.PI)));
      assert(Array.isArray(item.excludes) && item.excludes.every(other => token(other) && other !== item.category));
      assert(catalog.items.some(host => host.kind === 'primary' && host.slot === item.slot &&
        host.sockets.some(socket => socket.id === item.socket && (item.fit === 'universal' || item.fit === socket.fit))),
      item.id + ' has no compatible host');
    }

    const file = await readFile('public' + item.model);
    assert(item.runtimeProfile === undefined || (item.runtimeProfile === 'launch-hf' && item.assetVersion >= 5),
      'Unknown runtime asset profile');
    const highFidelity = item.runtimeProfile === 'launch-hf';
    assert(file.length <= (highFidelity ? 2 * 1024 ** 2 : 384 * 1024), item.id + ' exceeds the GLB budget');
    const gltf = readGlb(file);
    assert(!gltf.skins?.length && !gltf.animations?.length, 'Rigid piece must use the shared rig and animation library');
    assert(gltf.buffers.every(buffer => !buffer.uri) && (gltf.images ?? []).every(image => !image.uri), 'External dependencies are disallowed');
    const roots = gltf.scenes[gltf.scene].nodes.map(index => gltf.nodes[index]);
    assert(roots.length === 1 && roots[0].children?.length && !roots[0].translation && !roots[0].rotation &&
      !roots[0].scale && !roots[0].matrix, 'Export a single identity root');
    const segments = roots[0].children.map(index => gltf.nodes[index]);
    const expected = item.kind === 'primary' ? standard.segments[item.slot] : ['accessory'];
    assert.deepEqual(segments.map(segment => segment.extras?.segment).sort(), [...expected].sort());
    assert(segments.every(segment => !segment.translation && !segment.rotation && !segment.scale && !segment.matrix),
      'Segment wrapper must be at the canonical pivot');
    const primitives = gltf.meshes.flatMap(mesh => mesh.primitives);
    const triangles = primitives.reduce((sum, primitive) => sum + gltf.accessors[primitive.indices ?? primitive.attributes.POSITION].count / 3, 0);
    assert(triangles <= (highFidelity ? 65000 : 30000) && primitives.length <= 38, item.id + ' exceeds the geometry or draw-call budget');
  }
  for (const collection of catalog.collections) {
    assert(Array.isArray(collection.setItems), 'Declare coordinated set members in setItems');
    if (!collection.setItems.length) continue;
    const entries = collection.setItems.map(id => catalog.items.find(item => item.id === id && item.collection === collection.id));
    assert(entries.every(Boolean) && new Set(collection.setItems).size === entries.length, 'Invalid coordinated set');
    assert.deepEqual(entries.filter(item => item.kind === 'primary').map(item => item.slot).sort(), [...standard.slots].sort());
    assert.equal(new Set(entries.map(item => item.category ?? item.slot)).size, entries.length);
    for (const entry of entries.filter(item => item.kind === 'accessory')) {
      const host = entries.find(item => item.kind === 'primary' && item.slot === entry.slot);
      assert(host?.sockets.some(socket => socket.id === entry.socket &&
        (entry.fit === 'universal' || entry.fit === socket.fit)), 'Set accessory has no compatible socket');
      assert(!entry.excludes.some(other => entries.some(item => item.category === other)), 'Set accessory excludes another member');
    }
  }
  return catalog;
}

if (process.argv[1]?.endsWith('/validate.mjs')) {
  const catalog = await validate(JSON.parse(await readFile(process.argv[2] ?? 'src/degen/catalog.json', 'utf8')));
  console.log('Validated ' + catalog.items.length + ' models and previews.');
}
