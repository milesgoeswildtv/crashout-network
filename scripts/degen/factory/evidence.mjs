import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { chromium } from '@playwright/test';
import { build } from 'vite';
import sharp from 'sharp';
import { readGlb } from '../validate.mjs';
import { hash, here, inside, readJSON, repo, writeJSON } from './plan.mjs';
import { attemptPath, mode } from './queue.mjs';

const blender = join(here, '..', 'blender');
const size = 480;
const views = ['front', 'left', 'rear', 'hero'];
const cleanEnv = Object.fromEntries(['PATH', 'HOME', 'LANG', 'LC_ALL', 'USER', 'DISPLAY', 'XDG_RUNTIME_DIR',
  'SSL_CERT_FILE', 'NODE_EXTRA_CA_CERTS'].filter(key => process.env[key]).map(key => [key, process.env[key]]));

async function run(command, args, logfile) {
  const file = createWriteStream(logfile, { mode: 0o600 });
  try {
    await new Promise((resolve, reject) => {
      const process = spawn(command, args, { cwd: repo, env: cleanEnv, stdio: ['ignore', 'pipe', 'pipe'] });
      process.stdout.pipe(file, { end: false });
      process.stderr.pipe(file, { end: false });
      process.on('error', reject);
      process.on('close', (code, signal) => code === 0 ? resolve() :
        reject(new Error(command + ' exited with ' + (signal ?? code) + '. See ' + logfile)));
    });
  } finally {
    await new Promise((resolve, reject) => { file.once('error', reject); file.end(resolve); });
  }
}

function validateSource(buffer, live) {
  const gltf = readGlb(buffer);
  assert(gltf.buffers?.length === 1 && gltf.buffers.every(buffer => !buffer.uri) &&
    (gltf.images ?? []).every(image => image.bufferView !== undefined && !image.uri), 'Source GLB must be self-contained');
  assert(!gltf.skins?.length && !gltf.animations?.length, 'Source GLB must provide neutral rigid geometry');
  if (live) {
    assert(gltf.materials?.some(mat => mat.normalTexture && mat.pbrMetallicRoughness?.baseColorTexture &&
      mat.pbrMetallicRoughness?.metallicRoughnessTexture), 'Source GLB is missing embedded PBR maps');
  }
}

let reviewBundle;
async function bundledReview() {
  const result = await build({
    root: repo, configFile: false, logLevel: 'silent', publicDir: false,
    build: { write: false, minify: false, lib: { entry: join(here, 'review.ts'), name: 'DeoenFactory', formats: ['iife'] } },
  });
  return result[0].output.find(output => output.type === 'chunk').code;
}

export async function runtimeReview(files, evaluate) {
  const script = await (reviewBundle ??= bundledReview());
  const origin = 'https://deoen-factory.invalid';
  const html = (await readFile(join(here, 'review.html'), 'utf8')).replace('type="module" src="./review.ts"', 'src="/review.js"');
  const browser = await chromium.launch({
    executablePath: process.env.ASSET08_CHROMIUM ?? '/usr/bin/chromium',
    env: cleanEnv, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
      if (url.pathname === '/review.js') return route.fulfill({ contentType: 'text/javascript', body: script });
      if (url.pathname.startsWith('/__factory__/')) {
        const file = files.get(url.pathname.split('/').at(-1));
        return file ? route.fulfill({ contentType: 'model/gltf-binary', path: file }) : route.abort();
      }
      if (/^\/assets\/degen\/v[1-9]\d*\/[a-z0-9-]+\.glb$/.test(url.pathname)) {
        return route.fulfill({ contentType: 'model/gltf-binary', path: join(repo, 'public', url.pathname) });
      }
      return route.abort();
    });
    await page.goto(origin);
    try {
      await page.waitForFunction(() => typeof window.factoryReview === 'function', null, { timeout: 10000 });
      return await evaluate(page);
    } catch (error) {
      throw new Error('Runtime fixture failed: ' + (errors.at(-1) ?? error.message));
    }
  } finally {
    await browser.close();
  }
}

const label = (text, x, y, pixelSize = 21) => `<text x="${x}" y="${y}" fill="#eee9e3" font-family="sans-serif" font-size="${pixelSize}">${escape(text)}</text>`;
function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export async function sheet(tile, dir, spec, root) {
  const edge = 330, top = 102, row = 360;
  const width = 4 * edge, height = top + views.length * row;
  const images = [];
  const headings = ['Approved reference', 'Current catalog', 'Blender master', 'Runtime GLB'];
  const labels = [label(spec.item.name, 18, 31, 28), ...headings.map((heading, i) => label(heading, i * edge + 18, 66))];
  for (const [index, view] of views.entries()) {
    const y = top + index * row;
    const ref = spec.references[view === 'hero' ? 'module' : view];
    labels.push(label(view, 18, y, 15));
    const paths = [ref && inside(join(root, 'references'), ref.path),
      join(dir, 'current-' + view + '.png'), join(dir, 'master-' + view + '.png'), join(dir, 'runtime-' + view + '.png')];
    for (const [column, path] of paths.entries()) {
      if (!path) {
        labels.push(label('No approved isolated view', 18, y + 165, 16));
        continue;
      }
      const input = await sharp(path).resize(edge - 16, row - 36, {
        fit: 'contain', background: '#00000000',
      }).png().toBuffer();
      images.push({ input, left: column * edge + 8, top: y + 12 });
    }
  }
  images.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${labels.join('')}</svg>`) });
  await sharp({ create: { width, height, channels: 3, background: '#201a1e' } })
    .composite(images).jpeg({ quality: 91 }).toFile(tile);
}

async function contactGeometry(snapshots, id, dir) {
  const result = {};
  const inputs = new Map(snapshots.flatMap(snapshot => snapshot.attachments)
    .filter(part => part.id !== id).map(part => [part.id, part.path]));
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const directory = join(dir, 'contact-geometry');
  await mkdir(directory, { recursive: true });
  for (const [part, path] of inputs) {
    assert(/^\/assets\/degen\/v[1-9]\d*\/[a-z0-9-]+\.glb$/.test(path), 'Bad catalog mesh path');
    const source = join(repo, 'public', path);
    const bytes = await readFile(source);
    const gltf = readGlb(bytes);
    if (!gltf.extensionsUsed?.some(extension => ['EXT_meshopt_compression', 'KHR_meshopt_compression', 'EXT_texture_webp']
      .includes(extension))) {
      result[part] = source;
      continue;
    }
    const document = await io.readBinary(bytes);
    const root = document.getRoot();
    for (const material of root.listMaterials()) material.dispose();
    for (const texture of root.listTextures()) texture.dispose();
    for (const extension of root.listExtensionsUsed()) {
      if (extension.extensionName !== 'KHR_mesh_quantization') extension.dispose();
    }
    const uncompressed = join(directory, part + '.glb');
    await io.write(uncompressed, document);
    result[part] = uncompressed;
  }
  return result;
}

const coreFiles = id => [id + '.glb', id + '.webp', id + '-fit.webp', 'comparison.jpg', 'quality.json'];
export async function evidenceDigest(dir, id) {
  const names = (await readdir(dir)).filter(name => /^(mixed-|motion-).*\.png$/.test(name)).sort();
  const files = [...coreFiles(id), 'surface-contacts.json', ...names];
  return hash((await Promise.all(files.map(file => readFile(join(dir, file))))).map(hash).join(':'));
}

export async function processAsset(ctx, row) {
  const { db, root } = ctx;
  const spec = JSON.parse(row.spec);
  const id = row.id;
  const dir = attemptPath(root, row);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const original = await readFile(join(dir, 'source.glb'));
  let source = join(dir, 'artist-source.glb');
  let sourceData;
  try {
    sourceData = await readFile(source);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    source = join(dir, 'source.glb');
    sourceData = original;
  }
  validateSource(sourceData, mode(db) === 'live');
  const meta = join(dir, 'spec.json');
  await writeJSON(meta, spec);
  const master = join(dir, id + '.blend');
  const final = join(dir, id + '.glb');
  const exec = process.env.BLENDER_BIN ?? 'blender';
  const settings = mode(db) === 'mock' ? { size: 192, samples: 2, atlas: 256, triangles: 10000 } :
    { size: 640, samples: 20, atlas: 384, triangles: 18500 };
  const base = ['-b', '--disable-autoexec', '--python-exit-code', '1'];
  await run(exec, [...base, '--python', join(here, 'fit.py'), '--', meta, source, dir, settings.size, settings.samples],
    join(dir, 'fit.log'));
  const fit = await readJSON(join(dir, 'fit.json'));
  await run(exec, [...base, '--python', join(blender, 'production.py'), '--',
    'finish', '--master', master, '--out', dir, '--views', 'none', '--atlas', settings.atlas,
    '--triangle-target', settings.triangles, '--ambient-occlusion'], join(dir, 'bake.log'));
  await run(process.execPath, [join(blender, 'pack.mjs'), join(dir, id + '-raw.glb'), final, spec.item.slot],
    join(dir, 'pack.log'));
  const metrics = await readJSON(join(dir, id + '-metrics.json'));
  const [runtime, fallback] = await runtimeReview(new Map([[id + '.glb', final]]), async page => {
    const runtime = await page.evaluate(({ id, motion }) => window.factoryReview(id, motion),
      { id, motion: !!spec.motion && fit.motionConfigured });
    return [runtime, await page.evaluate(id => window.factoryFallback(id), id)];
  });
  const { renders, surfaceSamples, motionFrames, ...checks } = runtime;
  const poseFile = join(dir, 'runtime-transforms.json');
  const contactFile = join(dir, 'surface-contacts.json');
  const sources = await contactGeometry(surfaceSamples, id, dir);
  await writeJSON(poseFile, { surfaceSamples, motionFrames, sources });
  await run(exec, [...base, '--python', join(here, 'surface.py'), '--', id, join(dir, id + '-raw.glb'), poseFile, contactFile],
    join(dir, 'surface.log'));
  const contacts = await readJSON(contactFile);
  await Promise.all(Object.entries(renders).map(([key, data]) => writeFile(join(dir, key + '.png'), Buffer.from(data, 'base64'))));
  await sharp(join(dir, 'runtime-hero.png')).resize(size, size).webp({ quality: 91 }).toFile(join(dir, id + '.webp'));
  await writeFile(join(dir, id + '-fit.webp'), Buffer.from(fallback, 'base64'));
  await sheet(join(dir, 'comparison.jpg'), dir, spec, root);
  const report = {
    id, attempt: row.attempt, mode: mode(db), task: row.task, sourceBytes: sourceData.length,
    sourceHash: hash(original), fittedSourceHash: hash(sourceData), fit, runtime: metrics, compatibility: {
      ...checks, surface: { poses: contacts.poseSamples, posesWithContacts: contacts.poses.filter(sample => sample.contacts.length).length,
        motionSamples: contacts.motionSamples, motionContacts: contacts.motionContacts.length, report: 'surface-contacts.json' },
    },
    visualApproval: 'Pending', notes: [
      'Inspect all views and the mixed poses for silhouette, seam clearance, clipping, hardware and material fidelity.',
      'Frame times measure JavaScript submission on the local software renderer; they are not GPU benchmarks.',
      ...(!fit.motionConfigured ? ['Motion requires split rotor, ball race and ball geometry with authored pivot data.'] : []),
    ],
  };
  await writeJSON(join(dir, 'quality.json'), report);
  const previews = Object.keys(renders).filter(key => key.startsWith('mixed-') || key.startsWith('motion-'));
  await writeFile(join(dir, 'review.html'), `<!doctype html><meta charset="utf-8"><title>${escape(spec.item.name)}</title>
<h1>${escape(spec.item.name)}</h1><p>Attempt ${row.attempt}, pending review</p>
<p><a href="comparison.jpg">Comparison sheet</a> · <a href="quality.json">Quality report</a> · <a href="surface-contacts.json">Contact report</a> · <a href="${id}.glb">Runtime GLB</a></p>
<img src="comparison.jpg" alt="Approved, catalog, master and runtime views" width="100%">
<h2>Mixed outfits and poses</h2>${previews.map(key => `<img src="${key}.png" alt="${key}" title="${key}" width="240">`).join('')}`);
  return evidenceDigest(dir, id);
}
