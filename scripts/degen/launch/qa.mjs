import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { build } from 'vite';
import legacyCatalog from '../../../src/degen/catalog.json' with { type: 'json' };
import { launchCollections, launchItems, motionParts } from './registry.mjs';

const output = resolve(process.argv[2]);
const origin = 'https://deoen-launch-fixture.invalid';
const reports = join(output, 'evidence');
await mkdir(reports, { recursive: true });
const baseline = process.argv.includes('--baseline');
const quick = process.argv.includes('--tiles-only') || process.argv.includes('--arms-only-renders');
const armRenders = process.argv.includes('--arms-only-renders');
const rendersOnly = process.argv.includes('--renders-only');
const renderSetsFlag = process.argv.indexOf('--render-collections');
const renderSets = renderSetsFlag === -1 ? null : new Set(process.argv[renderSetsFlag + 1]?.split(','));
const updatedTilesFlag = process.argv.indexOf('--updated-tiles');
const updatedTiles = updatedTilesFlag === -1 ? null : new Set(process.argv[updatedTilesFlag + 1]?.split(','));
const matrixOnly = process.argv.includes('--matrix-only');
const benchmarkOnly = process.argv.includes('--benchmark-only');
const combinedOnly = process.argv.includes('--combined-motion');
const fittingImages = process.argv.includes('--fit-images');
const casesFlag = process.argv.indexOf('--clearance-cases');
const motionOnly = process.argv.includes('--motion');
const requestedMotion = motionOnly && process.argv[process.argv.indexOf('--motion') + 1];
const shortMotion = requestedMotion === 'all';
const sweepMotion = process.argv.includes('--motion-sampling');
const catalogFlag = process.argv.indexOf('--catalog');
const extra = catalogFlag === -1 ? { items: [], collections: [] } :
  JSON.parse(await readFile(resolve(process.argv[catalogFlag + 1]), 'utf8'));
const registry = [...launchItems, ...extra.items];
const collections = [...launchCollections, ...extra.collections];
const useReleased = process.argv.includes('--use-released');
const candidates = [];
const files = new Map();
const privateCandidates = new Set();
for (const item of registry) {
  const key = item.id + '.glb';
  const released = legacyCatalog.items.find(part => part.id === item.id);
  if (baseline) {
    if (released) {
      candidates.push(released);
      files.set(key, resolve('public' + released.model));
    }
    continue;
  }
  try {
    const status = JSON.parse(await readFile(join(output, 'runtime', item.id, 'status.json')));
    if (status.stage === 'fit-exported' && status.textureTransfer === 'preserved-source-uvs' && status.metrics.withinBudget) {
      candidates.push(item);
      privateCandidates.add(item.id);
      files.set(key, join(output, 'runtime', item.id, key));
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!files.has(key) && useReleased && released?.model === item.model) {
    candidates.push(released);
    files.set(key, resolve('public' + released.model));
  }
}
if (!candidates.length) throw Error('No fitted launch exports are ready to test');
const missing = registry.filter(item => !files.has(item.id + '.glb')).map(item => item.id);
const pageType = process.argv.includes('--mobile') ? 'mobile' : 'desktop';
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage(pageType === 'mobile' ? { viewport: { width: 390, height: 844 }, isMobile: true } : {});
  const bundle = await build({ configFile: false, publicDir: false, logLevel: 'silent',
    build: { write: false, minify: false, lib: { entry: 'scripts/degen/launch/qa.ts',
      name: 'DeoenLaunchFixture', formats: ['iife'] } } });
  const script = bundle[0].output.find(output => output.type === 'chunk').code;
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><canvas></canvas><script src="/qa.js"></script>' });
    if (url.pathname === '/qa.js') return route.fulfill({ contentType: 'text/javascript', body: script });
    if (url.pathname.startsWith('/__launch__/')) {
      const path = files.get(url.pathname.split('/').at(-1));
      return path ? route.fulfill({ path, contentType: 'model/gltf-binary' }) : route.abort();
    }
    if (/^\/assets\/degen\/v[1-9]\d*\/[a-z0-9-]+\.glb$/.test(url.pathname)) {
      return route.fulfill({ path: resolve('public' + url.pathname), contentType: 'model/gltf-binary' });
    }
    return route.abort();
  });
  await page.goto(origin);
  await page.waitForFunction(() => typeof window.launchLoad === 'function');
  const load = await page.evaluate(({ items, sets }) => window.launchLoad(items, sets), { items: candidates, sets: collections });
  if (combinedOnly) {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const enabled = await page.evaluate(() => window.launchCombinedMotion());
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await page.evaluate(() => window.launchCombinedMotion());
    const passed = enabled.active.every(Boolean) && reduced.active.every(active => !active) && enabled.fixed && reduced.fixed;
    await writeFile(join(reports, 'combined-motion.json'), JSON.stringify({ enabled, reduced, passed }, null, 2));
    console.log({ enabled, reduced, passed });
    if (!passed) process.exitCode = 1;
  } else if (casesFlag !== -1) {
    const cases = JSON.parse(await readFile(resolve(process.argv[casesFlag + 1]), 'utf8'));
    const results = [];
    for (const example of cases) {
      if (!/^[a-z0-9-]+$/.test(example.id)) throw Error('Invalid clearance case ID');
      const unavailable = Object.values(example.parts).filter(id => !files.has(id + '.glb') &&
        !legacyCatalog.items.some(item => item.id === id && item.kind === 'accessory'));
      if (unavailable.length) {
        results.push({ id: example.id, pose: example.pose, missing: unavailable, renders: [] });
        continue;
      }
      const renders = [];
      for (const [name, angle] of [['front', .15], ['side', 1.25], ['rear', Math.PI]]) {
        const png = await page.evaluate(({ parts, pose, seconds, joint, angle }) =>
          window.launchFitImage(parts, pose, seconds, joint, angle), { ...example, angle });
        const file = example.id + '-' + name + '.webp';
        await sharp(Buffer.from(png, 'base64')).flatten({ background: '#282126' })
          .webp({ quality: 92 }).toFile(join(reports, file));
        renders.push(file);
      }
      results.push({ id: example.id, pose: example.pose, missing: [], renders });
    }
    await writeFile(join(reports, 'targeted-clearances.json'), JSON.stringify(results, null, 2) + '\n');
    console.log(JSON.stringify({ cases: results.length, rendered: results.filter(result => result.renders.length).length }));
  } else if (fittingImages) {
    const bySet = id => Object.fromEntries(launchCollections.find(set => set.id === id).setItems
      .map(id => [candidates.find(item => item.id === id).slot, id]));
    const wave = (key, set, joint, overrides) => ({ key, parts: { ...bySet(set), ...overrides }, joint, pose: 'wave', seconds: .8 });
    const accessory = (key, set, id, joint) => {
      const { category } = legacyCatalog.items.find(item => item.id === id);
      return { key, parts: { ...bySet(set), [category]: id }, joint, pose: 'still', seconds: 0 };
    };
    const examples = [
      wave('zero-hour-croupier-shoulder', 'house-always-wins', 'upper_arm.L'),
      wave('fatal-attraction-soft-touch-shoulder', 'moth-mami', 'upper_arm.L'),
      wave('lockdown-shell-heartbreakers-elbow', 'panic-mode', 'forearm.L', { arms: 'drop-arms-heartbreakers' }),
      accessory('heartbreakers-copper-cuff', 'doll-damage', '01-arms-copper-cuff', 'hand.R'),
      accessory('brat-behavior-utility-pouch', 'doll-damage', '01-legs-utility-pouch', 'thigh.L'),
      accessory('nightcrawler-drop-chain', 'moth-mami', '02-legs-drop-chain', 'thigh.L'),
    ];
    for (const example of examples) {
      for (const [view, angle] of [['front', .15], ['side', example.joint.endsWith('.R') ? -1.2 : 1.2]]) {
        const png = await page.evaluate(({ parts, pose, seconds, joint, angle }) =>
          window.launchFitImage(parts, pose, seconds, joint, angle), { ...example, angle });
        await sharp(Buffer.from(png, 'base64')).flatten({ background: '#282126' })
          .webp({ quality: 92 }).toFile(join(reports, example.key + '-' + view + '.webp'));
      }
    }
  } else if (motionOnly) {
    if (!requestedMotion) throw Error('Specify one motion item ID');
    const motions = shortMotion ? Object.keys(motionParts) : [requestedMotion];
    for (const id of motions) {
      const motion = await page.evaluate(({ id, short, sweep }) => window.launchMechanism(id, short, sweep),
        { id, short: shortMotion, sweep: sweepMotion });
      if (shortMotion && motion.error) {
        console.log({ item: id, passed: false, error: motion.error });
        process.exitCode = 1;
        continue;
      }
      const dir = join(reports, id + (shortMotion ? '-short-motion' : '-motion-frames'));
      await mkdir(dir, { recursive: true });
      let number = 0;
      const clips = [];
      for (const clip of motion.clips) {
        clips.push({ pose: clip.pose, movingNodes: clip.movedNodes, stationaryOwner: clip.stationaryOwner, frames: clip.frames.length });
        for (const frame of clip.frames) {
          await sharp(Buffer.from(frame, 'base64')).flatten({ background: '#282126' }).png()
            .toFile(join(dir, String(++number).padStart(3, '0') + '.png'));
        }
      }
      const suffix = sweepMotion ? '-sweep' : shortMotion ? '-short' : '';
      await writeFile(join(reports, id + suffix + '-motion-transforms.json'),
        JSON.stringify(motion.clips.map(clip => ({ pose: clip.pose, samples: clip.transforms })), null, 2));
      await writeFile(join(reports, id + suffix + '-motion.json'), JSON.stringify({ ...motion, clips, frames: number }, null, 2));
      console.log({ item: id, passed: motion.passed, frames: number, error: motion.error });
      if (!motion.passed) process.exitCode = 1;
    }
  } else {
  const neutral = quick || benchmarkOnly || rendersOnly ? null : await page.evaluate(() => window.launchNeutral());
  const pose = quick || baseline || benchmarkOnly || rendersOnly ? null : await page.evaluate(() => window.launchPoses());
  if (process.argv.includes('--fit-details')) {
    await writeFile(join(reports, 'wave-clearance-details.json'),
      JSON.stringify(await page.evaluate(() => window.launchFitDetails()), null, 2));
  }
  const performance = quick || matrixOnly || rendersOnly ? null : await page.evaluate(mobile => window.launchClips(mobile), pageType === 'mobile');
  if (!quick && !rendersOnly) await writeFile(join(reports, (benchmarkOnly ? 'benchmark-' : '') + (baseline ? 'legacy-' : 'launch-') + pageType + '.json'),
    JSON.stringify({ loaded: candidates.length, missing, load, neutral, pose, performance,
      driver: 'Chromium SwiftShader software rendering. Synchronized frame time includes software rendering and is not a physical device GPU measurement.' }, null, 2));
  if (pageType === 'desktop' && !baseline && !matrixOnly && !benchmarkOnly) {
    const views = quick ? [['hero', .35], ['mixed', .42]] : [['hero', .35], ['front', 0], ['rear', Math.PI], ['left', Math.PI / 2], ['mixed', .42]];
    for (const set of collections) for (const [view, angle] of views) {
      if (renderSets && !renderSets.has(set.id)) continue;
      const png = await page.evaluate(({ id, angle, mix }) => window.launchOutfit(id, angle, mix), { id: set.id, angle, mix: view === 'mixed' });
      if (png) await sharp(Buffer.from(png, 'base64')).webp({ quality: 91 }).toFile(join(reports, set.id + '-' + view + '.webp'));
    }
    for (const item of candidates.filter(entry => privateCandidates.has(entry.id) &&
      (!armRenders || entry.slot === 'arms') && (!updatedTiles || updatedTiles.has(entry.id)))) {
      for (const isTile of [false, true]) {
        const png = await page.evaluate(({ id, tile }) => window.launchPart(id, tile), { id: item.id, tile: isTile });
        await sharp(Buffer.from(png, 'base64')).webp({ quality: 89 })
          .toFile(join(output, 'runtime', item.id, item.id + (isTile ? '-fit.webp' : '.webp')));
      }
    }
  }
  console.log(JSON.stringify({ fixtures: candidates.length, missing: missing.length, neutralCombinations: neutral?.tested, neutralFailures: neutral?.failures,
    poseSamples: pose?.checks.length, accessorySamples: pose?.accessories.length, hardware: 'SwiftShader' }));
  }
} finally {
  await browser.close();
}
