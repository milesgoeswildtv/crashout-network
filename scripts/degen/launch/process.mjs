import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { join, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { createHash } from 'node:crypto';
import isolation from './motion-isolation.json' with { type: 'json' };
import mechanisms from './mechanisms.json' with { type: 'json' };
import clearanceFits from './clearance-fits.json' with { type: 'json' };
import { launchItems, motionParts } from './registry.mjs';

const [workspace, id] = process.argv.slice(2);
assert(workspace && id && /^[a-z0-9-]+$/.test(id), 'Usage: process.mjs WORKSPACE ITEM_ID [--catalog FILE]');
const catalogIndex = process.argv.indexOf('--catalog');
const catalog = catalogIndex === -1 ? { items: launchItems } :
  JSON.parse(await readFile(resolve(process.argv[catalogIndex + 1]), 'utf8'));
const dir = join(resolve(workspace), 'runtime', id);
const raw = join(resolve(workspace), 'raw', id);
const item = catalog.items.find(m => m.id === id);
assert(item && item.kind === 'primary' && item.rig === 'degen-rigid-v1', 'Unknown or incompatible cosmetic module');
await mkdir(dir, { recursive: true, mode: 0o700 });
const write = (file, data) => writeFile(join(dir, file), JSON.stringify(data, null, 2) + '\n');
const cleanEnv = Object.fromEntries(['PATH', 'HOME', 'LANG', 'LC_ALL', 'USER', 'DISPLAY', 'XDG_RUNTIME_DIR']
  .filter(key => process.env[key]).map(key => [key, process.env[key]]));
const source = join(raw, 'source.glb');
const metadata = JSON.parse(await readFile(join(raw, 'source.json'), 'utf8'));
assert.equal(metadata.id, id);
assert.equal(createHash('sha256').update(await readFile(source)).digest('hex'), metadata.source.sha256);
await MeshoptSimplifier.ready;
const sourceModel = join(dir, 'working-source.glb');
async function existing(file) {
  try { await access(file); return true; } catch { return false; }
}
if (!await existing(sourceModel)) {
  const io = new NodeIO();
  const document = await io.read(source);
  // Keep a high-detail fit mesh, preserving texture seams, while reserving the unmodified source above.
  if (metadata.source.triangles > 270000) {
    await document.transform(weld(), simplify({ simplifier: MeshoptSimplifier,
      ratio: 230000 / metadata.source.triangles, error: .004, lockBorder: true }));
  }
  await io.write(sourceModel, document);
}
let overrides = {};
try { overrides = JSON.parse(await readFile(join(resolve(workspace), 'fit-overrides', id + '.json'))); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const motion = overrides.motion
  ? { ...overrides.motion, ...(overrides.motion.behavior === 'timeline' ? { settings: mechanisms[id] } : {}) }
  : motionParts[id] && { behavior: mechanisms[id] ? 'timeline' : motionParts[id] };
const spec = { item, fit: { ...overrides.fit, ...clearanceFits[id] }, motion: motion ?? null };
await write('spec.json', spec);

async function run(executable, args, log) {
  const file = createWriteStream(join(dir, log), { mode: 0o600 });
  try {
    await new Promise((done, fail) => {
      const child = spawn(executable, args, { env: cleanEnv, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout.pipe(file, { end: false });
      child.stderr.pipe(file, { end: false });
      child.on('error', fail);
      child.on('close', (code, signal) => code === 0 ? done() : fail(new Error(log + ' failed with ' + (signal ?? code))));
    });
  } finally {
    await new Promise(resolve => file.end(resolve));
  }
}
const blender = ['-b', '-t', '2', '--disable-autoexec', '--python-exit-code', '1', '--python'];
const master = join(dir, id + '.blend');
const packed = join(dir, id + '.glb');
try {
  if (!process.argv.includes('--retain-master') || !await existing(master)) {
    await run('blender', [...blender, 'scripts/degen/factory/fit.py', '--', join(dir, 'spec.json'), sourceModel, dir, '0', '12'], 'fit.log');
    if (isolation[id] && !overrides.motion) {
      await run('blender', [...blender, 'scripts/degen/launch/articulate.py', '--', master,
        'scripts/degen/launch/motion-isolation.json', id, join(dir, 'fit.json')], 'articulate.log');
    }
  }
  await run('blender', [...blender, 'scripts/degen/launch/finish_textured.py', '--', master, dir, '52000'], 'finish-textured.log');
  await run(process.execPath, ['scripts/degen/blender/pack.mjs', join(dir, id + '-raw.glb'), packed, item.slot, '--launch-preserve-pbr'], 'pack.log');
  await write('status.json', { item: id, stage: 'fit-exported', textureTransfer: 'preserved-source-uvs', approved: false,
    metrics: JSON.parse(await readFile(join(dir, id + '-metrics.json'))),
    fit: JSON.parse(await readFile(join(dir, 'fit.json'))), source: metadata.source });
} catch (error) {
  await write('status.json', { item: id, stage: 'needs-refit', error: error.message, approved: false });
  throw error;
}
