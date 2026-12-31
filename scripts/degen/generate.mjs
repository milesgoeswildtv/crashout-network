import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createCanvas, ImageData } from '@napi-rs/canvas';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRTextureTransform } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { halo, writeHalo } from './exit-halo.mjs';
import { model } from './models.mjs';
import { applyAssetVersions } from './asset-versions.mjs';
import { createCatalog } from './catalog.mjs';

globalThis.ImageData = ImageData;
globalThis.OffscreenCanvas = class {
  constructor(width, height) { this.canvas = createCanvas(width, height); }
  set width(value) { this.canvas.width = value; }
  set height(value) { this.canvas.height = value; }
  getContext(type) { return this.canvas.getContext(type); }
  async convertToBlob() { return new Blob([await this.canvas.encode('png')], { type: 'image/png' }); }
};

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const standard = JSON.parse(await readFile('src/degen/standard.json', 'utf8'));
const portraitsOnly = process.argv.includes('--portraits-only');
const legacy = portraitsOnly ? null : createCatalog(standard);
const catalog = legacy
  ? await applyAssetVersions(structuredClone(legacy))
  : JSON.parse(await readFile('src/degen/catalog.json', 'utf8'));
if (!portraitsOnly) {
  await mkdir('public/assets/degen/v2', { recursive: true });
  await writeFile('src/degen/catalog.json', JSON.stringify(catalog, null, 2) + '\n');
}
const portraits = Object.fromEntries(catalog.items.filter(item => item.kind === 'primary' && item.slot === 'head')
  .map(item => [item.id, { name: item.name, preview: item.preview }]));
await writeFile('src/degen/portraits.json', JSON.stringify(portraits, null, 2) + '\n');
const exporter = new GLTFExporter();
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRTextureTransform])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const item of legacy?.items ?? []) {
  if (item.assetVersion === 4) continue;
  if (item.id === halo.id) { await writeHalo(); continue; }
  const style = catalog.collections.findIndex(collection => collection.id === item.collection);
  const buffer = await exporter.parseAsync(model(item, style, standard), { binary: true });
  const document = await io.readBinary(new Uint8Array(buffer));
  await document.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  document.createExtension(EXTMeshoptCompression).setRequired(true);
  await io.write('public' + item.model, document);
}

if (!portraitsOnly) await import('./drop/build.mjs');
