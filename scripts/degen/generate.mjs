import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { model } from './models.mjs';
import { createCatalog } from './catalog.mjs';

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const standard = JSON.parse(await readFile('src/degen/standard.json', 'utf8'));
const portraitsOnly = process.argv.includes('--portraits-only');
const catalog = portraitsOnly ? JSON.parse(await readFile('src/degen/catalog.json', 'utf8')) : createCatalog(standard);
if (!portraitsOnly) {
  await mkdir('public/assets/degen/v1', { recursive: true });
  await writeFile('src/degen/catalog.json', JSON.stringify(catalog, null, 2) + '\n');
}
const portraits = Object.fromEntries(catalog.items.filter(item => item.kind === 'primary' && item.slot === 'head')
  .map(item => [item.id, { name: item.name, preview: item.preview }]));
await writeFile('src/degen/portraits.json', JSON.stringify(portraits, null, 2) + '\n');
const exporter = new GLTFExporter();
for (const item of portraitsOnly ? [] : catalog.items) {
  const style = catalog.collections.findIndex(collection => collection.id === item.collection);
  const buffer = await exporter.parseAsync(model(item, style, standard), { binary: true });
  await writeFile('public' + item.model, Buffer.from(buffer));
}
