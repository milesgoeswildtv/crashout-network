import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { buildPlan, modelDefaults, quote } from './plan.mjs';
import { approveSpend, initialize, jobFor, openQueue, pendingQuote, regenerate, rows, tick } from './queue.mjs';
import { client } from './meshy.mjs';
import { exchange } from './exchange.mjs';

async function fixture(t, ids = ['drop-head-tag-face']) {
  const dir = await mkdtemp(join(tmpdir(), 'deoen-factory-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  await mkdir(join(dir, 'inputs'));
  const pixels = await sharp({ create: { width: 48, height: 48, channels: 3, background: '#333' } }).png().toBuffer();
  for (const name of ['front', 'left']) await writeFile(join(dir, 'inputs', name + '.png'), pixels);
  const manifest = join(dir, 'inputs/batch.json');
  await writeFile(manifest, JSON.stringify({ name: 'factory-test', items: ids.map(id => ({
    id, brief: 'Approved design intent', references: { front: 'front.png', left: 'left.png' },
  })) }));
  const plan = await buildPlan(manifest);
  return { plan, root: join(dir, 'queue') };
}

test('supported PBR pricing and feature combinations', () => {
  assert.equal(quote(modelDefaults), 35);
  assert.equal(quote({ ...modelDefaults, model: 'meshy-7.1', geometry: 'standard', textures: '8k' }), 35);
  assert.throws(() => quote({ ...modelDefaults, model: 'meshy-7.1', geometry: '4k' }), /requires/);
  assert.throws(() => quote({ ...modelDefaults, model: 'meshy-6-lite' }), /Unsupported/);
});

test('submission waits for exact approval, streams source without auth and resumes in a new queue session', async t => {
  const { plan, root } = await fixture(t);
  const id = plan.jobs[0].item.id;
  const requests = [];
  const mesh = client({ key: 'test-secret', async request(url, options) {
    const dir = new URL(url).pathname;
    requests.push(dir);
    if (dir.includes('/balance')) return Response.json({ balance: 100 });
    if (dir === '/openapi/v2/multi-image-to-3d') {
      assert.equal(options.headers.authorization, 'Bearer test-secret');
      const body = JSON.parse(options.body);
      assert.equal(body.ai_model, 'meshy-7.5');
      assert.equal(body.texture_model, 'meshy-7');
      assert(body.enable_pbr && !body.should_remesh && body.image_urls.every(url => url.startsWith('data:image/png;base64,')));
      return Response.json({ id: 'test-id', status: 'PENDING' }, { status: 202 });
    }
    if (dir === '/openapi/v2/tasks/test-id') {
      return Response.json({ id: 'test-id', type: 'multi-image-to-3d', status: 'SUCCEEDED', consumed_credits: 35,
        output: { model_urls: { glb: 'https://assets.meshy.ai/model?token=discard-me' } } });
    }
    assert.equal(dir, '/model');
    assert.equal(options.headers, undefined);
    return new Response('test GLB');
  } });
  await openQueue(root, async ctx => {
    await initialize(ctx, plan, 'mock', 35);
    assert.equal(await tick(ctx, mesh, null, 1), null);
    assert.deepEqual(requests, []);
    const { digest } = pendingQuote(ctx.db);
    assert.throws(() => approveSpend(ctx.db, 'stale-quote', 35, 'test'), /Quote/);
    assert.throws(() => approveSpend(ctx.db, digest, 34, 'test'), /cap/);
    approveSpend(ctx.db, digest, 35, 'test');
    await tick(ctx, mesh, null, 1);
    assert.equal(jobFor(ctx.db, id).stage, 'remote');
  });
  await openQueue(root, async ctx => {
    await tick(ctx, mesh, null, 1);
    assert.equal(jobFor(ctx.db, id).stage, 'downloaded');
    await tick(ctx, mesh, async (_ctx, row) => {
      assert.equal(await readFile(join(root, 'artifacts', row.id, 'attempt-1/source.glb'), 'utf8'), 'test GLB');
      return 'mock-report';
    }, 1);
    assert.equal(jobFor(ctx.db, id).stage, 'review');
    assert.equal(jobFor(ctx.db, id).charged, 35);
    assert.equal(jobFor(ctx.db, id).evidence, 'mock-report');
    await assert.rejects(exchange(ctx, 5), /Mock evidence/);
  });
  assert.equal(requests.filter(path => path === '/openapi/v2/multi-image-to-3d').length, 1);
});

test('ambiguous POST or interrupted worker retains its reservation and never retries that request', async t => {
  const { plan, root } = await fixture(t, ['drop-head-tag-face', 'drop-torso-pit-boss']);
  let submissions = 0;
  const mesh = { balance: async () => 100, async submit() { submissions++; throw new Error('lost response'); } };
  await openQueue(root, async ctx => {
    await initialize(ctx, plan, 'mock', 70);
    approveSpend(ctx.db, pendingQuote(ctx.db).digest, 70, 'test');
    await tick(ctx, mesh, null, 1);
    assert.equal(jobFor(ctx.db, plan.jobs[0].item.id).stage, 'uncertain');
    assert.equal(await tick(ctx, mesh, null, 1), null);
    assert.equal(submissions, 1);
    assert.equal(pendingQuote(ctx.db).reservedOrCharged, 35);
    assert.throws(() => regenerate(ctx.db, plan.jobs[0].item.id, 'unsafe retry'), /resolve/);
  });
  await openQueue(root, async ctx => {
    ctx.db.exec("UPDATE jobs SET stage='submitting',reserved=credits WHERE stage='queued'");
    await tick(ctx, mesh, null, 1);
    assert(rows(ctx.db).every(row => row.stage === 'uncertain'));
    assert.equal(submissions, 1);
  });
});

test('a definite rate limit is retried later and regeneration requires another approval', async t => {
  const { plan, root } = await fixture(t);
  const mesh = client({ key: 'stub', async request(url) {
    if (url.endsWith('/balance')) return Response.json({ balance: 100 });
    return new Response(null, { status: 429, headers: { 'Retry-After': '45' } });
  } });
  await openQueue(root, async ctx => {
    await initialize(ctx, plan, 'mock', 70);
    approveSpend(ctx.db, pendingQuote(ctx.db).digest, 35, 'test');
    await tick(ctx, mesh, null, 1);
    const id = plan.jobs[0].item.id;
    const row = jobFor(ctx.db, id);
    assert.equal(row.stage, 'queued');
    assert.equal(row.reserved, 0);
    assert.equal(await tick(ctx, mesh, null, 1), null);
    ctx.db.exec("UPDATE jobs SET stage='remote-failed'");
    regenerate(ctx.db, id, 'Try another generation');
    assert.equal(jobFor(ctx.db, id).stage, 'unapproved');
    assert.equal(pendingQuote(ctx.db).credits, 35);
  });
});
