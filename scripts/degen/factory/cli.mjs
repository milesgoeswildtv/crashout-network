#!/usr/bin/env node
import assert from 'node:assert/strict';
import { access, copyFile, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { attemptPath, approveSpend, initialize, jobFor, mode, openQueue,
  pendingQuote, raiseLimit, reconcile, record, regenerate, rows, tick, update } from './queue.mjs';
import { buildPlan, opening, pricing, readJSON } from './plan.mjs';
import { client, mockClient } from './meshy.mjs';
import { processAsset } from './evidence.mjs';
import { exchange, matrix, review } from './exchange.mjs';

const usage = `DeØen Meshy production factory
  opening --source EXTRACTED_REFERENCE_PACK --out PREPARED_REFS
  plan --manifest BATCH_JSON
  init --manifest BATCH_JSON --queue DIRECTORY --cap CREDITS [--live]
  quote --queue DIRECTORY
  approve-spend --queue DIRECTORY --digest DIGEST --cap CREDITS --operator NAME [--live]
  raise-cap --queue DIRECTORY --cap CREDITS --operator NAME --notes APPROVAL [--live]
  work --queue DIRECTORY [--fixture FILE_OR_DIRECTORY | --live] [--limit STEPS] [--concurrency N] [--watch]
  status --queue DIRECTORY
  review --queue DIRECTORY --id ITEM --decision approve|reject --digest EVIDENCE --operator NAME --notes REVIEW
  retry --queue DIRECTORY --id ITEM
  refit --queue DIRECTORY --id ITEM --metadata FIT_AND_MOTION_JSON [--source EDITED_GLB] --notes REASON
  reconcile --queue DIRECTORY --id ITEM --task MESHY_TASK_ID --live
  close-task --queue DIRECTORY --id ITEM --operator NAME --notes RECONCILIATION [--live]
  regenerate --queue DIRECTORY --id ITEM --notes REASON
  matrix --queue DIRECTORY
  exchange-quote --queue DIRECTORY --version VERSION
  stage-exchange --queue DIRECTORY --version VERSION --digest DIGEST --operator NAME --notes REVIEW
See scripts/degen/factory/README.md for commands and data contracts.`;

const strings = ['source', 'out', 'manifest', 'queue', 'cap', 'digest', 'operator', 'fixture', 'limit', 'concurrency',
  'id', 'decision', 'notes', 'metadata', 'task', 'version'];
const { positionals: [command], values: options } = parseArgs({
  allowPositionals: true,
  options: { ...Object.fromEntries(strings.map(key => [key, { type: 'string' }])),
    live: { type: 'boolean' }, watch: { type: 'boolean' }, help: { type: 'boolean' } },
});
const needed = name => {
  assert(options[name], '--' + name + ' is required');
  return options[name];
};
const limit = (name, fallback, maximum = Number.MAX_SAFE_INTEGER) => {
  const value = options[name] === undefined ? fallback : Number(options[name]);
  assert(Number.isSafeInteger(value) && value > 0 && value <= maximum, 'Invalid --' + name);
  return value;
};
const print = value => console.log(JSON.stringify(value, null, 2));
const path = name => resolve(needed(name));
const assertMode = db => assert.equal(mode(db), options.live ? 'live' : 'mock', 'Use --live only with a live queue');
const liveClient = () => client({ key: process.env.MESHY_API_KEY });

async function work(root) {
  const attempts = limit('limit', options.watch ? Number.MAX_SAFE_INTEGER : 1);
  const concurrency = limit('concurrency', 4, 20);
  if (!options.live) needed('fixture');
  let mockJob;
  let api;
  for (let count = 0; count < attempts;) {
    const entry = await openQueue(root, async ctx => {
      assertMode(ctx.db);
      api ??= options.live ? liveClient() : mockClient(id => {
        const source = resolve(options.fixture);
        return source.endsWith('.glb') ? source : join(source, id.replace(/--attempt-\d+$/, '') + '.glb');
      }, () => mockJob);
      const transport = options.live ? api : {
        ...api, submit: (body, row) => { mockJob = row.id + '--attempt-' + row.attempt; return api.submit(body); },
      };
      return tick(ctx, transport, processAsset, concurrency);
    });
    if (entry) {
      count++;
      print({ step: count, id: entry });
    } else if (options.watch) {
      await sleep(3000);
    } else {
      break;
    }
  }
}

async function main() {
  if (!command || options.help) return console.log(usage);
  if (command === 'opening') {
    const manifest = await opening(path('source'), path('out'));
    const plan = await buildPlan(manifest);
    return print({ manifest, pieces: plan.jobs.length, credits: plan.total, digest: plan.digest });
  }
  if (command === 'plan') {
    const plan = await buildPlan(path('manifest'));
    return print({ name: plan.name, digest: plan.digest, pricing, credits: plan.total,
      pieces: plan.jobs.map(job => ({ id: job.item.id, credits: job.credits, views: job.views, model: job.config,
        profile: job.item.profile, requiredMotion: job.motion?.behavior })) });
  }
  const root = path('queue');
  if (command === 'work') return work(root);
  return openQueue(root, async ctx => {
    const { db } = ctx;
    switch (command) {
      case 'init': {
        const plan = await buildPlan(path('manifest'));
        await initialize(ctx, plan, options.live ? 'live' : 'mock', limit('cap'));
        return print(pendingQuote(db));
      }
      case 'quote':
        return print(pendingQuote(db));
      case 'approve-spend':
        assertMode(db);
        approveSpend(db, needed('digest'), limit('cap'), needed('operator'));
        return print({ queued: rows(db).filter(row => row.stage === 'queued').length, mode: mode(db) });
      case 'raise-cap':
        assertMode(db);
        raiseLimit(db, limit('cap'), needed('operator'), needed('notes'));
        return print(pendingQuote(db));
      case 'status':
        return print({ mode: mode(db), jobs: rows(db).map(({ spec, ...row }) => ({
          ...row, artifacts: attemptPath(ctx.root, row), slot: JSON.parse(spec).item.slot,
        })) });
      case 'reconcile':
        assertMode(db);
        assert(options.live, 'Reconcile is for live requests');
        return reconcile(db, liveClient(), jobFor(db, needed('id')), needed('task'));
      case 'retry': {
        const row = jobFor(db, needed('id'));
        assert(['spend-blocked', 'poll-blocked', 'process-blocked'].includes(row.stage), 'This job cannot be retried');
        if (row.stage === 'poll-blocked') db.prepare('UPDATE jobs SET failures=0 WHERE job=?').run(row.job);
        update(db, row, { 'spend-blocked': 'queued', 'poll-blocked': 'remote', 'process-blocked': 'downloaded' }[row.stage]);
        return;
      }
      case 'refit': {
        const row = jobFor(db, needed('id'));
        assert(['process-blocked', 'review', 'rejected'].includes(row.stage), 'Refit requires a reviewed or blocked local attempt');
        await access(join(attemptPath(ctx.root, row), 'source.glb'));
        const metadata = await readJSON(path('metadata'));
        const spec = JSON.parse(row.spec);
        assert(metadata.fit && Object.keys(metadata).every(key => ['fit', 'motion'].includes(key)), 'Supply only fit and motion metadata');
        if (spec.motion?.behavior) assert((metadata.motion ?? spec.motion).behavior === spec.motion.behavior,
          'Refitting must preserve required cosmetic motion');
        const updated = { ...spec, fit: metadata.fit, motion: metadata.motion ?? spec.motion };
        if (options.source) {
          const derivative = join(attemptPath(ctx.root, row), 'artist-source.glb');
          await copyFile(path('source'), derivative + '.partial');
          await rename(derivative + '.partial', derivative);
        }
        db.prepare("UPDATE jobs SET spec=?,stage='downloaded',note=?,review=NULL,evidence=NULL WHERE job=?")
          .run(JSON.stringify(updated), needed('notes'), row.job);
        return;
      }
      case 'review':
        return review(ctx, jobFor(db, needed('id')), {
          decision: needed('decision'), operator: needed('operator'), notes: needed('notes'), evidence: needed('digest'),
        });
      case 'close-task': {
        assertMode(db);
        const row = jobFor(db, needed('id'));
        assert(['poll-blocked', 'uncertain'].includes(row.stage), 'Only unresolved remote tasks can be closed');
        const detail = { operator: needed('operator'), notes: needed('notes'), originalStage: row.stage };
        db.exec('BEGIN');
        try {
          record(db, row.job, 'task-closed-credit-reserved', detail);
          update(db, row, 'remote-failed', 'Operator closed the task. Credit reservation retained.');
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        return;
      }
      case 'regenerate':
        return regenerate(db, needed('id'), needed('notes'));
      case 'matrix': {
        const result = await matrix(ctx);
        return print({ tested: result.tested, findings: result.failures.length, path: join(ctx.root, 'opening-matrix.json') });
      }
      case 'exchange-quote':
        return print(await exchange(ctx, limit('version')));
      case 'stage-exchange':
        return print(await exchange(ctx, limit('version'), {
          digest: needed('digest'), operator: needed('operator'), notes: needed('notes'),
        }));
      default:
        throw new Error('Unknown command: ' + command);
    }
  }, { readOnly: ['status', 'quote'].includes(command) });
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
