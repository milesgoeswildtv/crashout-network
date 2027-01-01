import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import catalog from '../../../src/degen/catalog.json' with { type: 'json' };
import standard from '../../../src/degen/standard.json' with { type: 'json' };
import crops from './opening-crops.json' with { type: 'json' };
import briefs from './opening-briefs.json' with { type: 'json' };

export const here = dirname(fileURLToPath(import.meta.url));
export const repo = resolve(here, '../../..');
export const items = new Map(catalog.items.map(item => [item.id, item]));
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const hashJSON = value => hash(JSON.stringify(value));
export const readJSON = async file => JSON.parse(await readFile(file, 'utf8'));
export const writeJSON = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
export const token = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
export const pricing = 'https://docs.meshy.ai/api/pricing';

const allowedViews = ['front', 'left', 'right', 'rear', 'top', 'bottom', 'module'];
export const modelDefaults = { model: 'meshy-7.5', geometry: '2k', textures: '4k' };
export function quote(config) {
  assert(['meshy-7.5', 'meshy-7.1'].includes(config.model), 'Unsupported PBR generation model');
  assert(['standard', '2k', '4k'].includes(config.geometry), 'Unsupported geometry resolution');
  assert(config.geometry !== '4k' || config.model === 'meshy-7.5', '4K geometry requires Meshy 7.5');
  assert(['2k', '4k', '8k'].includes(config.textures), 'Unsupported texture resolution');
  return (config.textures === '8k' ? 35 : 30) + (config.geometry === 'standard' ? 0 : 5);
}

export function inside(root, path) {
  assert(typeof path === 'string' && !isAbsolute(path), 'Expected a relative path');
  const file = resolve(root, path);
  const rel = relative(root, file);
  assert(rel && rel !== '..' && !rel.startsWith('..' + sep), 'Path escapes the input directory');
  return file;
}

async function cropImage(file, region, output) {
  let image = sharp(file);
  const { width, height } = await image.metadata();
  if (region?.length && Array.isArray(region[0])) {
    const xs = region.flatMap(points => points.filter((_, i) => i % 2 === 0));
    const ys = region.flatMap(points => points.filter((_, i) => i % 2 === 1));
    const left = Math.min(...xs), top = Math.min(...ys);
    const w = Math.max(...xs) - left, h = Math.max(...ys) - top;
    const shapes = region.map(points => '<polygon points="' + points.map((n, i) => n - (i % 2 ? top : left)).join(' ') + '"/>');
    const mask = Buffer.from('<svg width="' + w + '" height="' + h + '" xmlns="http://www.w3.org/2000/svg">' + shapes.join('') + '</svg>');
    const isolated = await image.extract({ left, top, width: w, height: h }).ensureAlpha()
      .composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
    image = sharp(isolated);
  } else if (region) {
    const [left, top, right, bottom] = region;
    assert(left >= 0 && top >= 0 && right <= width && bottom <= height);
    image = image.extract({ left, top, width: right - left, height: bottom - top });
  }
  const pixels = await image.resize({ width: 960, height: 960, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  await sharp(pixels).extend({ top: 12, bottom: 12, left: 12, right: 12, background: '#00000000' }).png().toFile(output);
}

export async function opening(source, out) {
  assert(out !== resolve(source), 'Keep prepared references separate from approved originals');
  await mkdir(out, { recursive: true, mode: 0o700 });
  const entries = [];
  for (const [collectionId, spec] of Object.entries(crops)) {
    const collection = catalog.collections.find(entry => entry.id === collectionId);
    for (const id of collection.setItems) {
      const item = items.get(id);
      const dir = join(out, id);
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const refs = {};
      for (const [view, region] of Object.entries(spec[item.slot])) {
        const file = view === 'module' ? '03-modular-five-piece-breakdown.png' : '02-front-left-side-back.png';
        const path = join(id, view + '.png');
        await cropImage(join(source, spec.folder, file), region, join(out, path));
        refs[view] = path;
      }
      const motion = id === 'drop-torso-zero-hour' ? { behavior: 'zero-hour-roulette' } : undefined;
      entries.push({ id, brief: briefs[id], references: refs, motion });
    }
  }
  const file = join(out, 'batch.json');
  await writeJSON(file, { name: 'opening-collections', defaults: modelDefaults, items: entries });
  return file;
}

export async function buildPlan(file) {
  const source = dirname(file);
  const manifest = await readJSON(file);
  assert(token(manifest.name), 'Invalid batch name');
  assert(Array.isArray(manifest.items) && manifest.items.length > 0, 'Batch must specify items');
  const seen = new Set();
  const jobs = [];
  for (const entry of manifest.items) {
    const item = items.get(entry.id);
    assert(item?.kind === 'primary' && item.rig === standard.rig && !seen.has(entry.id), 'Unknown or duplicate primary item ' + entry.id);
    seen.add(entry.id);
    assert(typeof entry.brief === 'string' && entry.brief.trim() && entry.brief.length <= 650, 'Missing or oversized design brief');
    const config = { ...modelDefaults, ...manifest.defaults, ...entry.generation };
    assert(Object.keys(config).every(key => Object.hasOwn(modelDefaults, key)), 'Unknown Meshy option');
    const credits = quote(config);
    const references = {};
    assert(entry.references?.front, 'A front reference is required for ' + item.id);
    const requested = entry.views ?? ['front', 'left', 'right', 'rear', 'top', 'bottom'].filter(view => entry.references[view]);
    assert(Array.isArray(requested) && requested[0] === 'front' && requested.length >= 2 && requested.length <= 4 &&
      new Set(requested).size === requested.length, 'Specify 2–4 distinct generation views, front first');
    for (const [view, path] of Object.entries(entry.references)) {
      assert(allowedViews.includes(view), 'Unknown view ' + view);
      assert(/^(\.png|\.jpe?g|\.webp)$/i.test(extname(path)), 'Unsupported reference filename');
      const bytes = await readFile(inside(source, path));
      assert(bytes.length <= 20_000_000, 'Reference exceeds the Meshy limit');
      const { format, width, height } = await sharp(bytes, { limitInputPixels: 178956970 }).metadata();
      assert(['png', 'jpeg', 'webp'].includes(format) && width >= 32 && height >= 32 && width * height <= 178956970,
        'Invalid reference ' + view);
      references[view] = { path, sha256: hash(bytes), format, bytes: bytes.length };
    }
    assert(requested.every(view => view !== 'module' && references[view]), 'Generation view has no image');
    jobs.push({ item, credits, config, references, views: requested, brief: entry.brief.trim(),
      fit: entry.fit ?? {}, motion: entry.motion ?? null });
  }
  return { name: manifest.name, source, jobs, total: jobs.reduce((sum, job) => sum + job.credits, 0),
    digest: hashJSON({ name: manifest.name, jobs }) };
}
