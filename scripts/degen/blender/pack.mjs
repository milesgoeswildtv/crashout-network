import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { readGlb, standard } from '../validate.mjs';

const [raw, final, slot, tier] = process.argv.slice(2);
assert(tier === undefined || tier === '--high-fidelity' || tier === '--launch-preserve-pbr', 'Unknown packing profile');
const preserve = tier === '--launch-preserve-pbr';
const experimental = tier === '--high-fidelity' || preserve;
const maxima = experimental ? { bytes: 2 * 1024 ** 2, triangles: 65000, primitives: 38 } :
  { bytes: 384 * 1024, triangles: 30000, primitives: 38 };
assert(raw && final && standard.slots.includes(slot), 'Usage: node pack.mjs input.glb output.glb slot');
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const source = await readFile(raw);
const doc = await io.readBinary(source);
const gltf = doc.getRoot();
const normalMaps = new Set(gltf.listMaterials().map(material => material.getNormalTexture()));
const responseMaps = new Set(gltf.listMaterials().map(material => material.getMetallicRoughnessTexture()));
// Three derives the tangent frame in its normal-map shader when tangents are omitted.
for (const mesh of gltf.listMeshes()) {
  for (const primitive of mesh.listPrimitives()) primitive.setAttribute('TANGENT', null);
}
const originalTextures = new Map(gltf.listTextures().map(texture => [texture, Buffer.from(texture.getImage())]));
async function encodeAtlases({ baseEdge, normalEdge, responseEdge, baseQuality, responseQuality }) {
  for (const [texture, pixels] of originalTextures) {
    const encoding = sharp(pixels);
    const edge = responseMaps.has(texture) ? responseEdge : normalMaps.has(texture) ? normalEdge : baseEdge;
    const image = await encoding.resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
      .webp({ lossless: normalMaps.has(texture), quality: responseMaps.has(texture) ? responseQuality : baseQuality,
        effort: 5 }).toBuffer();
    texture.setImage(image).setMimeType('image/webp');
  }
}
doc.createExtension(EXTTextureWebP).setRequired(true);
await encodeAtlases(experimental ? { baseEdge: 1024, normalEdge: 960, responseEdge: 896,
  baseQuality: 94, responseQuality: 91 } :
  { baseEdge: 384, normalEdge: 320, responseEdge: 224, baseQuality: 89, responseQuality: 82 });
await doc.transform(dedup(), meshopt({ encoder: MeshoptEncoder, level: 'high',
  quantizePosition: experimental ? 14 : 12, quantizeNormal: experimental ? 10 : 8,
  quantizeTexcoord: experimental ? 13 : 11 }));
let bytes = Buffer.from(await io.writeBinary(doc));
const firstEncodingBytes = bytes.length;
if (bytes.length > maxima.bytes) {
  // Retry with closer atlas sizes before reducing any silhouette geometry.
  await encodeAtlases(experimental ? { baseEdge: 896, normalEdge: 832, responseEdge: 768,
    baseQuality: 91, responseQuality: 88 } :
    { baseEdge: 368, normalEdge: 280, responseEdge: 208, baseQuality: 87, responseQuality: 80 });
  bytes = Buffer.from(await io.writeBinary(doc));
}
if (preserve && bytes.length > maxima.bytes) {
  // Dense normal maps can dominate the runtime payload even after the first
  // retry. Keep the source, silhouette and material channels intact.
  for (const normalEdge of [768, 704, 640]) {
    await encodeAtlases({ baseEdge: 896, normalEdge, responseEdge: 768,
      baseQuality: 91, responseQuality: 88 });
    bytes = Buffer.from(await io.writeBinary(doc));
    if (bytes.length <= maxima.bytes) break;
  }
}
const file = readGlb(bytes);
const roots = file.scenes[file.scene].nodes.map(idx => file.nodes[idx]);
const identity = node => ['translation', 'rotation', 'scale', 'matrix'].every(key => node[key] === undefined);
assert.equal(roots.length, 1);
assert(identity(roots[0]), 'Root transform must be identity');
const segments = roots[0].children.map(idx => file.nodes[idx]);
assert.deepEqual(segments.map(node => node.extras?.segment).sort(), [...standard.segments[slot]].sort());
assert(segments.every(identity), 'All segments must be identity');
assert(!file.animations?.length && !file.skins?.length, 'Rigid cosmetic only');
assert(file.buffers.every(buffer => !buffer.uri) && (file.images ?? []).every(image => !image.uri));
const primitives = file.meshes.flatMap(mesh => mesh.primitives);
const triangles = primitives.reduce((sum, p) => sum + file.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
const metrics = {
  rawBytes: source.length, firstEncodingBytes, bytes: bytes.length, triangles, primitives: primitives.length,
  maxima, experimental,
  occlusion: gltf.listMaterials().some(material => !!material.getOcclusionTexture()),
  extensions: file.extensionsUsed,
  textures: gltf.listTextures().map(texture => ({
    name: texture.getName(), size: texture.getSize(), bytes: texture.getImage().byteLength, type: texture.getMimeType(),
  })),
};
if (experimental && !preserve) assert(metrics.occlusion, 'Experimental GLBs must embed baked occlusion');
if (preserve) {
  const material = gltf.listMaterials().find(mat => mat.getBaseColorTexture() &&
    mat.getNormalTexture() && mat.getMetallicRoughnessTexture());
  assert(material, 'Launch export must embed the source color, normal and metallic-roughness maps');
  const sample = await sharp(material.getBaseColorTexture().getImage()).stats();
  assert(sample.channels.slice(0, 3).some(channel => channel.max > 60 && channel.mean > 8),
    'Exported base color is blank or crushed to black');
}
metrics.withinBudget = Object.keys(metrics.maxima).every(key => metrics[key] <= metrics.maxima[key]);
await writeFile(final, bytes);
await writeFile(final.replace(/\.glb$/, '-metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
console.log(JSON.stringify(metrics));
if (!metrics.withinBudget) process.exitCode = 2;
