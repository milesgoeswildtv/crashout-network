import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readGlb } from '../validate.mjs';

const root = resolve(process.argv[2]);
const id = process.argv[3];
assert(/^[a-z0-9-]+$/.test(id));
const dir = join(root, 'raw', id);
const bytes = await readFile(join(dir, 'source.glb'));
const gltf = readGlb(bytes);
const jsonSize = bytes.readUInt32LE(12);
const bin = 20 + jsonSize + 8;
assert.equal(bytes.toString('ascii', bin - 4, bin - 1), 'BIN');
assert(gltf.images?.length && gltf.images.every(image => !image.uri && image.bufferView !== undefined), 'Expected embedded source textures');
const sha256 = data => createHash('sha256').update(data).digest('hex');
const targets = ['base-color', 'metallic-roughness', 'normal', 'emissive', 'occlusion'];
const roleByImage = new Map();
for (const mat of gltf.materials) {
  [mat.pbrMetallicRoughness?.baseColorTexture, mat.pbrMetallicRoughness?.metallicRoughnessTexture,
    mat.normalTexture, mat.emissiveTexture, mat.occlusionTexture].forEach((map, index) => {
    if (map) roleByImage.set(gltf.textures[map.index].source, targets[index]);
  });
}
await mkdir(join(dir, 'maps'), { recursive: true });
const maps = [];
for (const [i, image] of gltf.images.entries()) {
  const view = gltf.bufferViews[image.bufferView];
  const start = bin + (view.byteOffset ?? 0);
  const map = bytes.subarray(start, start + view.byteLength);
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[image.mimeType];
  assert(ext, 'Unexpected texture format');
  const file = 'maps/' + String(i).padStart(2, '0') + '-' + (roleByImage.get(i) ?? 'image') + '.' + ext;
  await writeFile(join(dir, file), map);
  maps.push({ file, bytes: map.length, mime: image.mimeType, sha256: sha256(map) });
}
const plan = JSON.parse(await readFile(join(root, 'ledger/plan.json')));
const item = (plan.jobs ?? plan).find(entry => entry.id === id);
assert(item, 'The source asset is missing from the generation ledger');
const views = item.views ?? [{ file: join(root, 'inputs/revision-2', item.path), sha256: item.inputSha256 }];
await mkdir(join(dir, 'references'), { recursive: true });
for (const [i, view] of views.entries()) {
  assert.equal(sha256(await readFile(view.file)), view.sha256);
  await copyFile(view.file, join(dir, 'references', String(i + 1).padStart(2, '0') + '.png'));
}
const loadLedger = suffix => readFile(join(root, 'ledger', id + '.' + suffix + '.json'), 'utf8').then(JSON.parse);
await writeFile(join(dir, 'source.json'), JSON.stringify({
  id, task: await loadLedger('task'), submission: await loadLedger('result'), request: item.request ?? plan.settings, wave: item.wave,
  quotedCredits: item.cost ?? plan.quotedCreditsPerModule, source: { bytes: bytes.length, sha256: sha256(bytes),
    triangles: gltf.meshes.flatMap(mesh => mesh.primitives)
      .reduce((sum, prim) => sum + gltf.accessors[prim.indices ?? prim.attributes.POSITION].count / 3, 0) },
  maps, references: views.map(({ file, ...data }) => ({ originalFile: file.split('/').at(-1), ...data })),
}, null, 2) + '\n');
