import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const catalog = JSON.parse(await readFile('src/degen/catalog.json', 'utf8'));
const uri = process.env.DEGEN_RENDER_URL ?? 'http://127.0.0.1:3000';
const browser = await chromium.launch({
  executablePath: process.env.ASSET08_CHROMIUM || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1020 } });
try {
  await page.goto(uri + '/scripts/degen/render.html');
  await page.waitForFunction(() => window.degenRender);
  const sheet = await page.evaluate(() => window.degenFallbackSheet());
  await writeFile('public/assets/degen/v3/resident-parts.webp', Buffer.from(sheet.split(',')[1], 'base64'));
  if (process.argv.includes('--exit-halo')) {
    const item = catalog.items.find(item => item.id === 'drop-head-exit-sign-halo');
    const url = await page.evaluate(id => window.degenRender({ id, size: 320, angle: .35 }), item.id);
    const result = spawnSync('convert', ['png:-', '-quality', '90', 'public' + item.preview], { input: Buffer.from(url.split(',')[1], 'base64') });
    if (result.status !== 0) throw new Error('Exit Sign Halo thumbnail render failed');
    console.log(await page.evaluate(() => window.degenMatrix()));
    const evidence = process.env.DEGEN_EVIDENCE ?? 'test-results/degen';
    await mkdir(evidence, { recursive: true });
    for (const set of catalog.collections) {
      if (!set.setItems.length) continue;
      const base = catalog.items.filter(part => set.setItems.includes(part.id) && part.kind === 'primary');
      const parts = Object.fromEntries(base.map(part => [part.slot, part.id]));
      parts[item.category] = item.id;
      for (const [pose, angle] of [['still', .15], ['wave', 2.56], ['walk', 1]]) {
        const url = await page.evaluate(params => window.degenRender(params), { parts, pose, angle, time: .55, size: 360 });
        await writeFile(evidence + '/' + set.id + '-' + pose + '.png', Buffer.from(url.split(',')[1], 'base64'));
      }
    }
  } else if (!process.argv.includes('--fallback-only')) await renderCatalog();
} finally { await browser.close(); }

async function renderCatalog() {
  console.log(await page.evaluate(() => window.degenMatrix()));
  await writeFile('public/assets/degen/v2/authoring-template.glb', Buffer.from(await page.evaluate(() => window.degenTemplate())));
  const render = async parameters => Buffer.from((await page.evaluate(args => window.degenRender(args), parameters)).split(',')[1], 'base64');
  function webp(input, path) {
    const result = spawnSync('convert', ['png:-', '-quality', '88', path], { input });
    if (result.status !== 0) throw new Error(result.stderr?.toString() || 'ImageMagick conversion failed');
  }
  for (const item of catalog.items) {
    const angle = item.kind === 'accessory' && item.slot === 'torso' ? Math.PI * .83 : .43;
    webp(await render({ id: item.id, size: 256, angle }), 'public' + item.preview);
  }
  const evidence = process.env.DEGEN_EVIDENCE ?? 'test-results/degen';
  await mkdir(evidence, { recursive: true });
  const loadout = (indices, accessories = false) => Object.fromEntries(['head', 'arms', 'torso', 'legs', 'feet'].flatMap((slot, i) => {
    const group = catalog.items.filter(item => item.slot === slot && item.collection === catalog.collections[indices[i]].id);
    return group.filter(item => catalog.collections[indices[i]].setItems.includes(item.id) && (accessories || item.kind === 'primary')).map(item => [item.category ?? slot, item.id]);
  }));
  for (const [index, collection] of catalog.collections.entries()) {
    if (!collection.setItems.length) continue;
    const indices = Array(5).fill(index);
    webp(await render({ parts: loadout(indices, true), size: 640 }), 'public' + collection.poster);
    if (collection.basePoster) webp(await render({ parts: loadout(indices), size: 640 }), 'public' + collection.basePoster);
  }
  const samples = [
    { name: 'vinyl-idle', indices: [0, 0, 0, 0, 0], pose: 'idle', time: 1.2 },
    { name: 'street-walk', indices: [1, 1, 1, 1, 1], pose: 'walk', time: .32 },
    { name: 'menaces-wave', indices: [2, 2, 2, 2, 2], pose: 'wave', time: 1.1 },
    { name: 'wide-head-short-legs', indices: [2, 1, 1, 2, 0], pose: 'idle', time: 2.1 },
    { name: 'long-legs-broad-torso', indices: [0, 2, 2, 1, 2], pose: 'walk', time: .87 },
    { name: 'street-head-wide-arms', indices: [1, 2, 0, 2, 1], pose: 'wave', time: .8 },
  ];
  for (const { name, indices, pose, time } of samples) {
    const parts = loadout(indices, true);
    await writeFile(evidence + '/' + name + '.png', await render({ parts, pose, time, size: 450, angle: .36 }));
    if (name === 'wide-head-short-legs' || name === 'long-legs-broad-torso') {
      await writeFile(evidence + '/' + name + '-back.png', await render({ parts, pose, time, size: 450, angle: 2.62 }));
    }
  }
}
