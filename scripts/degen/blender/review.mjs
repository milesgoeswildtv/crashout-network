import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const out = resolve(process.argv[2] ?? 'test-results/deoen-blender');
const base = process.env.DEGEN_RENDER_URL ?? 'http://127.0.0.1:3198';
const candidates = [
  ['snake-eyes', 'drop-head-snake-eyes'],
  ['zero-hour', 'drop-torso-zero-hour'],
];
const files = new Map(await Promise.all(candidates.map(async ([directory, id]) =>
  [id + '.glb', await readFile(resolve(out, directory, id + '.glb'))])));
const evidence = resolve(out, 'runtime-evidence');
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.ASSET08_CHROMIUM ?? '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', error => console.error(error.message));
  await page.route('**/__deoen_pilot__/*.glb', route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill({ contentType: 'model/gltf-binary', body: files.get(name) });
  });
  await page.goto(base + '/scripts/degen/blender/review.html');
  await page.waitForFunction(() => window.pilotMatrix, undefined, { timeout: 30000 });
  const save = (file, value) => writeFile(resolve(evidence, file), JSON.stringify(value, null, 2) + '\n');
  const matrix = await page.evaluate(() => window.pilotMatrix());
  assert.equal(matrix.tested, 135);
  await save('neutral-matrix.json', matrix);
  const groups = await page.evaluate(() => window.pilotSamples());
  await save('pose-matrices.json', groups);
  const motion = await page.evaluate(() => window.pilotMotion());
  assert(motion.every(sample => sample.ballTravelMeters > .1 && sample.rotorRadians > .8 &&
    sample.torsoUnchanged && sample.secondRotorUnchanged));
  await save('zero-hour-motion.json', motion);
  const capture = async (dir, label, args) => {
    const png = await page.evaluate(options => window.pilotRender(options), args);
    await writeFile(resolve(dir, label + '.png'), Buffer.from(png, 'base64'));
  };
  for (const [folder, id] of candidates) {
    for (const view of ['hero', 'front', 'left', 'rear']) {
      await capture(resolve(out, folder), 'runtime-' + view, { id, view });
    }
    await sharp(resolve(out, folder, 'runtime-hero.png'))
      .resize(512, 512).webp({ quality: 90 }).toFile(resolve(out, folder, id + '.webp'));
  }
  for (const [group, pose, time] of [
    ['both-compact', 'still', 0], ['both-compact', 'wave', .8], ['snake-street', 'walk', .3],
    ['snake-standard', 'smoke', 2.2], ['zero-street-legs', 'sit', 2], ['zero-standard-legs', 'dice', .9],
  ]) {
    for (const view of ['front', 'left', 'rear']) {
      await capture(evidence, group + '-' + pose + '-' + view, { group, pose, time, view });
    }
  }
  await save('viewport-benchmark.json', await page.evaluate(() => window.pilotBenchmark()));
  console.log(JSON.stringify({ neutralCases: matrix.tested, envelopeFailures: matrix.failures.length,
    poseSamples: groups.reduce((sum, group) => sum + group.samples.length, 0), independentlyMovingPoses: motion.length }));
} finally {
  await browser.close();
}
