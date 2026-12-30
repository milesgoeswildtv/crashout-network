import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const [output, baseline, control, mode = 'review', framesPath] = process.argv.slice(2);
assert(output && baseline && control && ['review','footage','benchmark','gates'].includes(mode),
  'Usage: high-fidelity-review.mjs output baseline control.glb [review|footage|benchmark|gates] [frames-directory]');
const out = resolve(output);
const server = process.env.DEGEN_RENDER_URL ?? 'http://127.0.0.1:3198';
const candidates = [
  ['snake-eyes', 'drop-head-snake-eyes'],
  ['zero-hour', 'drop-torso-zero-hour'],
];
const bodies = new Map();
for (const [folder,id] of candidates) {
  bodies.set('refined/' + id + '.glb', await readFile(resolve(out,folder,id + '.glb')));
  bodies.set('previous/' + id + '.glb', await readFile(resolve(baseline,folder,id + '.glb')));
}
bodies.set('geometry-control/drop-torso-zero-hour.glb', await readFile(resolve(control)));
const evidence = resolve(out,'technical');
await mkdir(evidence,{ recursive: true });
const save = (filename,value) => writeFile(resolve(evidence,filename),JSON.stringify(value,null,2)+'\n');

const browser = await chromium.launch({
  executablePath: process.env.ASSET08_CHROMIUM ?? '/usr/bin/chromium',
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 810 } });
  page.on('pageerror', error => console.error(error.message));
  await page.route(url => url.pathname.startsWith('/__deoen_pilot__/'), route => {
    const id = new URL(route.request().url()).pathname.split('/__deoen_pilot__/')[1];
    const data = bodies.get(id);
    return data ? route.fulfill({ contentType: 'model/gltf-binary', body: data }) : route.abort();
  });
  await page.goto(server + '/scripts/degen/blender/review.html?experiment=1');
  await page.waitForFunction(() => window.experimentMath,undefined,{timeout:30000});
  const capture = async (directory,label,args) => {
    const image = await page.evaluate(input => window.pilotRender(input),args);
    const data = Buffer.from(image,'base64');
    const pixels = await sharp(data).stats();
    assert(!pixels.isOpaque && pixels.channels.at(-1).mean > 2, 'Empty review render ' + label);
    await writeFile(resolve(directory,label+'.png'),data);
  };

  async function testGates() {
    const regular = await page.evaluate(() => window.experimentGate());
    const visibility = await page.evaluate(() => window.experimentActualVisibility());
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    const reduced = await page.evaluate(() => window.experimentGate());
    await save('motion-gates.json',{ regular,visibility,reduced });
    assert(regular.paused && regular.spinsWhenPermitted && visibility.pausedOffscreen && visibility.resumesOnscreen,
      JSON.stringify({ regular,visibility }));
    assert(reduced.paused && reduced.prefersReducedMotion && !reduced.spinsWhenPermitted,JSON.stringify(reduced));
  }

  if (mode === 'review') {
    const matrix = await page.evaluate(() => window.pilotMatrix());
    assert.equal(matrix.tested,135);
    await save('neutral-matrix.json',matrix);
    const costumes = await page.evaluate(() => window.pilotSamples());
    assert(costumes.every(group => group.accessories.every(accessory => accessory.expected && accessory.mounted === 1)));
    await save('pose-matrices.json',costumes);
    const shots = [
      ['both-compact','still',0], ['both-compact','wave',.8], ['snake-street','walk',.3],
      ['snake-standard','smoke',2.2], ['zero-street-legs','sit',2], ['zero-standard-legs','dice',.9],
    ];
    const runtime = resolve(out,'mixed');
    await mkdir(runtime,{recursive:true});
    for (const [group,pose,time] of shots) {
      for (const view of ['front','left','rear']) {
        await capture(runtime,group+'-'+pose+'-'+view,{ group,pose,time,view,size:620 });
      }
    }
    for (const [folder,id] of candidates) {
      const directory = resolve(out,folder);
      for (const view of ['front','left','rear','hero','detail']) {
        for (const variant of ['previous','refined']) {
          await capture(directory,variant+'-'+view,{ id,variant,view,size:view==='detail' ? 1024 : 760 });
        }
      }
      await sharp(resolve(directory,'refined-hero.png'))
        .resize(512).webp({quality:92}).toFile(resolve(directory,id+'.webp'));
    }
    await capture(resolve(out,'zero-hour'),'geometry-control-detail',
      { id:'drop-torso-zero-hour',variant:'geometry-control',view:'detail',size:1024 });
    const math = await page.evaluate(() => window.experimentMath());
    for (const spin of math) {
      assert(spin.idle >= 4 && spin.idle <= 12 && spin.duration >= 2 && spin.duration <= 5);
      const { rotor,race } = spin.frames.at(-1);
      const pocket = Math.PI / 2 - 2 * Math.PI * (spin.pocket + .5)/26;
      assert(Math.abs(Math.atan2(Math.sin(race-rotor-pocket), Math.cos(race-rotor-pocket))) < 1e-7);
    }
    await save('mechanical-path-samples.json',math);
    const poses = await page.evaluate(() => window.experimentAnimatedPoses());
    assert(poses.every(s => s.activity && s.wheelTurn > .02 && s.localTravel > .01 && s.rigIdentical));
    await save('ambient-shared-poses.json',poses);
    await testGates();
    console.log(JSON.stringify({ neutralCases:matrix.tested, envelopeFailures:matrix.failures.length,
      posedSamples:costumes.reduce((n,group) => n+group.samples.length,0), autonomousPoses:poses.length }));
  } else if (mode === 'gates') {
    await testGates();
  } else if (mode === 'benchmark') {
    const samples = [];
    for (const [folder,id] of candidates) {
      const builds = folder === 'zero-hour' ? ['previous','refined','geometry-control'] : ['previous','refined'];
      for (const variant of builds) {
        const data = await page.evaluate(([key,name]) => window.experimentBench(key,name),[id,variant]);
        console.log(id,variant,JSON.stringify(data));
        samples.push(data);
      }
    }
    await save('performance.json',{
      method:'Local GLB load-to-ready on unique URLs, followed by warmed draws with a synchronous pixel readback on Chromium SwiftShader. Effective throughput is software-only. Texture bytes are RGBA8 estimates, not GPU telemetry.',
      samples,
    });
  } else {
    assert(framesPath,'Footage requires a separate frames folder');
    const fps = 12;
    const chapters = [['still',13,true],['walk',41,false],['sit',69,false],['smoke',81,true]];
    for (const [pose,seed,detail] of chapters) {
      const dir = resolve(framesPath,pose);
      await mkdir(dir,{recursive:true});
      await page.evaluate(([pose,seed]) => window.experimentStartVideo(pose,seed),[pose,seed]);
      for (let frame = 0; frame < 5*fps; frame++) {
        const png = await page.evaluate(([delta,detail]) => window.experimentVideoFrame(delta,detail),[1/fps,detail]);
        await writeFile(resolve(dir,String(frame).padStart(4,'0')+'.jpg'),Buffer.from(png,'base64'));
      }
      console.log('Captured',pose,5*fps,'frames at',fps,'fps');
    }
  }
} finally {
  await browser.close();
}
