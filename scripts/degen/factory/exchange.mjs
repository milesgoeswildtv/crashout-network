import assert from 'node:assert/strict';
import { access, copyFile, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { evidenceDigest, runtimeReview } from './evidence.mjs';
import { hashJSON, items, readJSON, writeJSON } from './plan.mjs';
import { attemptPath, mode, record, rows } from './queue.mjs';

export async function review(ctx, row, { decision, operator, notes, evidence }) {
  assert(row.stage === 'review', 'Generate evidence before recording a review');
  assert(['approve', 'reject'].includes(decision) && operator?.trim() && notes?.trim(), 'Record a reviewer and findings');
  const dir = attemptPath(ctx.root, row);
  const digest = await evidenceDigest(dir, row.id);
  assert(digest === row.evidence && digest === evidence, 'Review must match the current evidence digest');
  const report = await readJSON(join(dir, 'quality.json'));
  if (decision === 'approve') {
    assert(report.runtime.withinBudget && report.fit.motionConfigured && report.compatibility.motionFailures.length === 0,
      'Budget or required motion checks failed. Refit the asset before approving.');
  }
  const detail = { decision, operator, notes, evidence: digest, date: new Date().toISOString() };
  ctx.db.exec('BEGIN');
  try {
    ctx.db.prepare('UPDATE jobs SET review=?,stage=? WHERE job=?')
      .run(JSON.stringify(detail), decision === 'approve' ? 'approved' : 'rejected', row.job);
    record(ctx.db, row.job, 'review', detail);
    ctx.db.exec('COMMIT');
  } catch (error) {
    ctx.db.exec('ROLLBACK');
    throw error;
  }
  await writeJSON(join(dir, 'decision.json'), detail);
}

function latest(db) {
  return [...new Map(rows(db).map(row => [row.id, row])).values()];
}

export async function matrix(ctx) {
  const jobs = latest(ctx.db);
  assert.equal(jobs.length, 15, 'Expected fifteen opening cosmetics');
  const files = new Map();
  for (const row of jobs) {
    assert(['review', 'approved'].includes(row.stage), 'Review candidate has not been generated: ' + row.id);
    const dir = attemptPath(ctx.root, row);
    assert.equal(await evidenceDigest(dir, row.id), row.evidence);
    files.set(row.id + '.glb', join(dir, row.id + '.glb'));
  }
  const report = await runtimeReview(files, page => page.evaluate(ids => window.factoryMatrix(ids), jobs.map(row => row.id)));
  report.candidates = jobs.map(row => ({ id: row.id, evidence: row.evidence }));
  await writeJSON(join(ctx.root, 'opening-matrix.json'), report);
  return report;
}

async function releasePlan(ctx, version) {
  assert.equal(mode(ctx.db), 'live', 'Mock evidence cannot be staged for Exchange');
  assert(Number.isSafeInteger(version) && version >= 5 && version <= 999, 'A valid asset version is required');
  const release = [];
  for (const row of latest(ctx.db)) {
    assert(row.stage === 'approved', 'Each latest attempt in the batch needs visual and compatibility approval');
    const current = items.get(row.id);
    const snapshot = JSON.parse(row.spec).item;
    const decision = JSON.parse(row.review);
    assert(current?.unlock === 'exchange' && hashJSON(current) === hashJSON(snapshot), 'Exchange catalog identity changed: ' + row.id);
    assert(version > current.assetVersion && decision.decision === 'approve' && decision.evidence === row.evidence,
      'Expected a newer version and approved evidence for ' + row.id);
    assert.equal(await evidenceDigest(attemptPath(ctx.root, row), row.id), row.evidence, 'Approved files changed');
    const path = '/assets/degen/v' + version + '/' + row.id;
    release.push({ id: row.id, sku: 'DEGEN-' + row.id.toUpperCase(), attempt: row.attempt, evidence: decision.evidence,
      from: { version: current.assetVersion, model: current.model, preview: current.preview },
      to: { version, model: path + '.glb', preview: path + '.webp' } });
  }
  assert(release.length > 0, 'No approved items');
  let matrix;
  if (release.length === 15 && release.every(row => ['coat-check', 'loaded-dice', 'house-always-wins']
    .includes(items.get(row.id).collection))) {
    matrix = await readJSON(join(ctx.root, 'opening-matrix.json'));
    assert.equal(matrix.tested, 243, 'Run the opening batch compatibility matrix');
    assert.deepEqual(matrix.candidates, release.map(({ id, evidence }) => ({ id, evidence })), 'Matrix is stale');
  }
  return { version, release, matrix: matrix && { digest: hashJSON(matrix), tested: matrix.tested, findings: matrix.failures.length },
    digest: hashJSON({ release, matrix }) };
}

const sqlString = value => "'" + value.replaceAll("'", "''") + "'";
function migration(release, reverse) {
  const values = release.map(row => {
    const [before, after] = reverse ? [row.to, row.from] : [row.from, row.to];
    return '(' + [row.id, row.sku, before.model, before.preview, after.model, after.preview, String(before.version), String(after.version)]
      .map(sqlString).join(',') + ')';
  }).join(',\n    ');
  return `begin;
do $factory$
declare
  item record;
  owned_product uuid;
begin
  for item in select * from (values
    ${values}
  ) as versions(id,sku,old_model,old_preview,new_model,new_preview,old_version,new_version)
  loop
    select p.product_id into strict owned_product
      from network_economy.degen_parts p
      join public.shop_products s on s.id=p.product_id and s.game_key is null and s.sku=item.sku
      join network_economy.items e on e.product_id=p.product_id
      where p.id=item.id and p.definition->>'id'=item.id
        and p.definition->>'model'=item.old_model and p.definition->>'preview'=item.old_preview
        and p.definition->>'assetVersion'=item.old_version
        and e.asset=item.old_model and e.preview=item.old_preview
      for update of p,e;

    update network_economy.degen_parts
      set definition=definition || jsonb_build_object('model',item.new_model,'preview',item.new_preview,
        'assetVersion',item.new_version::integer)
      where id=item.id and product_id=owned_product;
    update network_economy.items set asset=item.new_model,preview=item.new_preview
      where product_id=owned_product;
  end loop;
end
$factory$;
commit;
`;
}

export async function exchange(ctx, version, approval) {
  const plan = await releasePlan(ctx, version);
  if (!approval) return plan;
  assert(approval.digest === plan.digest && approval.operator?.trim() && approval.notes?.trim(),
    'Batch ingestion requires separate approval of the exact release and its compatibility findings');
  const out = join(ctx.root, 'exchange-v' + version);
  try {
    await access(out);
    throw new Error('An Exchange package already exists for version ' + version);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const staging = await mkdtemp(out + '-staging-');
  try {
    const assets = join(staging, 'public/assets/degen/v' + version);
    await mkdir(assets, { recursive: true, mode: 0o700 });
    for (const entry of plan.release) {
      const source = attemptPath(ctx.root, entry);
      for (const suffix of ['.glb', '.webp', '-fit.webp']) {
        await copyFile(join(source, entry.id + suffix), join(assets, entry.id + suffix));
      }
    }
    await writeJSON(join(staging, 'catalog-asset-versions.json'), Object.fromEntries(plan.release.map(row => [row.id, row.to.version])));
    await writeFile(join(staging, 'apply.sql'), migration(plan.release, false));
    await writeFile(join(staging, 'rollback.sql'), migration(plan.release, true));
    await writeJSON(join(staging, 'release.json'), { ...plan, approval, stagedAt: new Date().toISOString() });
    await rename(staging, out);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return { ...plan, out };
}
