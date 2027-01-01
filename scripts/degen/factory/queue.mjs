import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { realpathSync } from 'node:fs';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { hash, hashJSON, inside, repo } from './plan.mjs';
import { generationRequest, RequestError } from './meshy.mjs';

export const now = () => Math.floor(Date.now() / 1000);
const active = "('submitting','uncertain','remote','poll-blocked')";
const lockName = 'operator-lock.sqlite';

export async function openQueue(root, action, { readOnly = false } = {}) {
  if (!readOnly) await mkdir(root, { recursive: true, mode: 0o700 });
  root = realpathSync(root);
  const boundary = relative(repo, root);
  assert(isAbsolute(boundary) || boundary === '..' || boundary.startsWith('..' + sep) ||
    boundary.startsWith('test-results' + sep), 'Queue must be outside the repository or in test-results/');
  if (readOnly) {
    const db = new DatabaseSync(join(root, 'queue.sqlite'), { readOnly: true });
    try {
      return await action({ db, root });
    } finally {
      db.close();
    }
  }
  const lock = new DatabaseSync(join(root, lockName));
  let db;
  try {
    lock.exec('BEGIN IMMEDIATE');
    db = new DatabaseSync(join(root, 'queue.sqlite'));
    db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS approvals(
        digest TEXT PRIMARY KEY, cap INTEGER NOT NULL, approved_at INTEGER NOT NULL, operator TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS jobs(
        job INTEGER PRIMARY KEY, id TEXT NOT NULL, attempt INTEGER NOT NULL, spec TEXT NOT NULL,
        credits INTEGER NOT NULL, approval TEXT REFERENCES approvals(digest),
        stage TEXT NOT NULL DEFAULT 'unapproved', task TEXT UNIQUE, charged INTEGER, reserved INTEGER DEFAULT 0,
        due INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0, note TEXT,
        evidence TEXT, review TEXT, UNIQUE(id,attempt)
      );
      CREATE TABLE IF NOT EXISTS events(
        id INTEGER PRIMARY KEY, job INTEGER REFERENCES jobs(job), type TEXT NOT NULL,
        timestamp INTEGER NOT NULL, information TEXT NOT NULL
      );
    `);
    return await action({ db, root });
  } finally {
    db?.close();
    lock.close();
  }
}

function cfg(db, key) {
  return db.prepare('SELECT value FROM config WHERE key=?').get(key)?.value;
}
function setting(db, key, value) {
  db.prepare('INSERT INTO config VALUES (?, ?)').run(key, String(value));
}
export function mode(db) {
  const value = cfg(db, 'mode');
  assert(value === 'mock' || value === 'live', 'Initialize a queue first');
  return value;
}
export function record(db, job, type, details) {
  db.prepare('INSERT INTO events(job,type,timestamp,information) VALUES (?,?,?,?)')
    .run(job, type, now(), JSON.stringify(details));
}

export function raiseLimit(db, limit, operator, notes) {
  const previous = Number(cfg(db, 'limit'));
  assert(Number.isSafeInteger(limit) && limit > previous, 'A new lifetime cap must exceed the existing one');
  assert(operator?.trim() && notes?.trim(), 'Record explicit cap approval');
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE config SET value=? WHERE key='limit'").run(String(limit));
    record(db, null, 'credit-limit-raised', { previous, limit, operator, notes });
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function attemptPath(root, row) {
  return join(root, 'artifacts', row.id, 'attempt-' + row.attempt);
}
export function rows(db) {
  return db.prepare('SELECT * FROM jobs ORDER BY job').all();
}

export async function initialize({ db, root }, plan, runMode, limit) {
  assert(['mock', 'live'].includes(runMode));
  assert(Number.isSafeInteger(limit) && limit > 0, 'Specify a positive lifetime credit cap');
  assert(!cfg(db, 'mode'), 'Queue already initialized');
  for (const job of plan.jobs) {
    for (const ref of Object.values(job.references)) {
      const from = inside(plan.source, ref.path);
      assert.equal(hash(await readFile(from)), ref.sha256, 'Reference changed during initialization');
      const to = inside(join(root, 'references'), ref.path);
      await mkdir(join(to, '..'), { recursive: true, mode: 0o700 });
      await copyFile(from, to);
    }
  }
  db.exec('BEGIN');
  try {
    setting(db, 'mode', runMode);
    setting(db, 'limit', limit);
    setting(db, 'plan', plan.digest);
    setting(db, 'name', plan.name);
    const insert = db.prepare('INSERT INTO jobs(id,attempt,spec,credits) VALUES (?, 1, ?, ?)');
    for (const spec of plan.jobs) insert.run(spec.item.id, JSON.stringify(spec), spec.credits);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const exposure = db => db.prepare('SELECT coalesce(sum(max(reserved,coalesce(charged,0))),0) AS spent FROM jobs').get().spent;
export function pendingQuote(db) {
  const jobs = db.prepare("SELECT job,id,attempt,credits,spec FROM jobs WHERE stage='unapproved' ORDER BY job").all();
  const credits = jobs.reduce((sum, row) => sum + row.credits, 0);
  return { mode: mode(db), name: cfg(db, 'name'), limit: Number(cfg(db, 'limit')), reservedOrCharged: exposure(db),
    credits, digest: hashJSON([cfg(db, 'plan'), jobs]), attempts: jobs.map(({ id, attempt, credits }) => ({ id, attempt, credits })) };
}

export function approveSpend(db, digest, cap, operator) {
  const plan = pendingQuote(db);
  assert(plan.credits > 0 && digest === plan.digest, 'Quote changed or contains no jobs');
  assert(Number.isSafeInteger(cap) && cap >= plan.credits && cap + plan.reservedOrCharged <= plan.limit,
    'Approval cap must cover the quote and fit within the lifetime limit');
  assert(typeof operator === 'string' && operator.trim(), 'Record the approving operator');
  const committed = db.prepare("SELECT coalesce(sum(credits),0) AS total FROM jobs WHERE stage='queued'").get().total;
  assert(cap + committed + plan.reservedOrCharged <= plan.limit, 'Existing approved jobs already reserve the remaining limit');
  db.exec('BEGIN');
  try {
    db.prepare('INSERT INTO approvals VALUES (?,?,?,?)').run(digest, cap, now(), operator);
    db.prepare("UPDATE jobs SET approval=?, stage='queued' WHERE stage='unapproved'").run(digest);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function update(db, row, stage, note = null, due = 0) {
  db.prepare('UPDATE jobs SET stage=?,note=?,due=? WHERE job=?').run(stage, note, due, row.job);
}

export function jobFor(db, id, attempt) {
  const row = db.prepare('SELECT * FROM jobs WHERE id=? AND (? IS NULL OR attempt=?) ORDER BY attempt DESC LIMIT 1')
    .get(id, attempt ?? null, attempt ?? null);
  assert(row, 'No matching job');
  return row;
}

export function regenerate(db, id, reason) {
  const row = jobFor(db, id);
  assert(['rejected', 'remote-failed', 'process-blocked'].includes(row.stage), 'Reject or resolve the latest attempt before regenerating');
  assert(reason?.trim(), 'A regeneration reason is required');
  db.prepare('INSERT INTO jobs(id,attempt,spec,credits,note) VALUES (?,?,?,?,?)')
    .run(id, row.attempt + 1, row.spec, row.credits, reason);
}

async function poll(ctx, meshy, row) {
  const { db, root } = ctx;
  try {
    const task = await meshy.task(row.task);
    const charge = Number.isSafeInteger(task.consumed_credits) && task.consumed_credits >= 0 ? task.consumed_credits : null;
    if (charge !== null) db.prepare('UPDATE jobs SET charged=? WHERE job=?').run(charge, row.job);
    if (['PENDING', 'IN_PROGRESS'].includes(task.status)) {
      update(db, row, 'remote', null, now() + Math.max(mode(db) === 'mock' ? 0 : 8, task.wait));
      return;
    }
    if (['FAILED', 'CANCELED'].includes(task.status)) {
      if (charge === 0) db.prepare('UPDATE jobs SET reserved=0 WHERE job=?').run(row.job);
      update(db, row, 'remote-failed', 'Meshy task ' + task.status);
      return;
    }
    assert.equal(task.status, 'SUCCEEDED', 'Unknown Meshy status');
    assert(task.output?.model_urls?.glb, 'Meshy task has no GLB output');
    const dir = attemptPath(root, row);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await meshy.download(task.output.model_urls.glb, join(dir, 'source.glb'));
    db.prepare('UPDATE jobs SET failures=0 WHERE job=?').run(row.job);
    update(db, row, 'downloaded');
  } catch (error) {
    db.prepare('UPDATE jobs SET failures=failures+1 WHERE job=?').run(row.job);
    update(db, row, row.failures >= 4 ? 'poll-blocked' : 'remote', error.message,
      now() + Math.max(error.retrySeconds ?? 0, 15 * 2 ** row.failures));
  }
}

export async function reconcile(db, meshy, row, task) {
  assert(row.stage === 'uncertain', 'Reconciliation requires uncertain submission state');
  const result = await meshy.task(task);
  assert(result.id === task && result.type === 'multi-image-to-3d', 'Task ID or task type does not match');
  if (mode(db) === 'live') {
    const spec = JSON.parse(row.spec);
    assert.equal(result.input?.texture_prompt, spec.brief + ' Studio collectible finish. Preserve material boundaries and asymmetry.',
      'Remote task does not match the artwork brief');
  }
  db.prepare("UPDATE jobs SET task=?,stage='remote',note=NULL,due=0 WHERE job=?").run(task, row.job);
}

async function submit(ctx, meshy, row) {
  const { db, root } = ctx;
  const spent = exposure(db);
  const approval = db.prepare('SELECT cap FROM approvals WHERE digest=?').get(row.approval);
  const byApproval = db.prepare('SELECT coalesce(sum(max(reserved,coalesce(charged,0))),0) AS spent FROM jobs WHERE approval=?').get(row.approval).spent;
  if (!approval || spent + row.credits > Number(cfg(db, 'limit')) || byApproval + row.credits > approval.cap) {
    update(db, row, 'spend-blocked', 'Credit cap would be exceeded');
    return;
  }
  let body;
  try {
    body = await generationRequest(JSON.parse(row.spec), join(root, 'references'));
  } catch {
    update(db, row, 'spend-blocked', 'Need the exact reference bytes from the approved quote');
    return;
  }
  try {
    if (await meshy.balance() < row.credits) {
      update(db, row, 'spend-blocked', 'Meshy balance is below the estimate');
      return;
    }
  } catch (error) {
    update(db, row, 'spend-blocked', error.message);
    return;
  }
  db.prepare("UPDATE jobs SET reserved=credits,stage='submitting',note=NULL WHERE job=?").run(row.job);
  let result;
  try {
    result = await meshy.submit(body, row);
  } catch (error) {
    if (error instanceof RequestError && error.knownRejected) {
      db.prepare('UPDATE jobs SET reserved=0 WHERE job=?').run(row.job);
      update(db, row, error.status === 429 ? 'queued' : 'spend-blocked', error.message,
        now() + (error.status === 429 ? Math.max(15, error.retrySeconds) : 0));
    } else {
      update(db, row, 'uncertain', 'Meshy may have accepted the request. Reconcile the task before spending again.');
    }
    return;
  }
  db.prepare("UPDATE jobs SET task=?,stage='remote',due=? WHERE job=?")
    .run(result.id, now() + Math.max(result.wait, mode(db) === 'mock' ? 0 : 8), row.job);
}

export async function tick(ctx, meshy, processAsset, concurrency) {
  const { db } = ctx;
  mode(db);
  db.exec("UPDATE jobs SET stage='uncertain',note='Interrupted during submission. Reconcile in Meshy.' WHERE stage='submitting'");
  db.exec("UPDATE jobs SET stage='downloaded',note='Resuming interrupted local production' WHERE stage='processing'");
  let row = db.prepare("SELECT * FROM jobs WHERE stage='remote' AND due<=? ORDER BY job LIMIT 1").get(now());
  if (row) {
    await poll(ctx, meshy, row);
    return row.id;
  }
  const inFlight = db.prepare('SELECT count(*) AS n FROM jobs WHERE stage IN ' + active).get().n;
  row = db.prepare("SELECT * FROM jobs WHERE stage='queued' AND due<=? ORDER BY job LIMIT 1").get(now());
  if (row && inFlight < concurrency) {
    await submit(ctx, meshy, row);
    return row.id;
  }
  row = db.prepare("SELECT * FROM jobs WHERE stage='downloaded' ORDER BY job LIMIT 1").get();
  if (!row) return null;
  update(db, row, 'processing');
  try {
    const digest = await processAsset(ctx, row);
    db.prepare('UPDATE jobs SET evidence=? WHERE job=?').run(digest, row.job);
    update(db, row, 'review');
  } catch (error) {
    update(db, row, 'process-blocked', error.message);
  }
  return row.id;
}
