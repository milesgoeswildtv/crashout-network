import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const project = 'ehoiimqjovoecqjgpksl';
const network = 'https://crashout-network-staging.pages.dev';
const game = 'https://folded-poker-staging.afterdarklabs.workers.dev';
const supabase = `https://${project}.supabase.co`;
const issuer = `${supabase}/auth/v1`;
const callback = `${game}/api/auth/crashout/callback`;
const scope = { project, game, network };
const candidate = { folded: 'dec49585b78f088cecf5b3284761526b04542276', network: '280bd94440b4bef2f6e7131caa66c0d3f0b9a602', project };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const literal = s => `'${String(s).replaceAll("'", "''")}'`;
const required = name => {
  assert.ok(process.env[name], `Missing ${name}`);
  return process.env[name];
};
const secret = required('FOLDED_STAGING_SERVICE_ROLE_KEY');
const managementToken = required('SUPABASE_ACCESS_TOKEN');
const requireNetwork = createRequire(join(resolve(required('FOLDED_NETWORK_CANDIDATE_PATH')), 'package.json'));
const { createClient } = requireNetwork('@supabase/supabase-js');
const admin = createClient(supabase, secret, { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin;
const publishableKey = required('FOLDED_STAGING_PUBLISHABLE_KEY');
const path = resolve(required('FOLDED_STAGING_FIXTURES_FILE'));
const approval = JSON.parse(readFileSync(required('FOLDED_LOAD_APPROVAL_FILE'), 'utf8'));
assert.equal(approval.project, project);
assert.ok(typeof approval.approvalReference === 'string' && approval.approvalReference.trim().length >= 5, 'Record the workload authorization before provisioning');
const requested = Number(process.argv[2]);
const combined = approval.maxTournaments * 50 + approval.maxTables * 8;
assert.ok(Number.isInteger(requested) && requested > 0 && requested <= Math.min(1120, combined, approval.maxSockets), 'Requested pool exceeds approved staging size');
const initialCoin = approval.initialCoinPerFixture;
assert.ok(Number.isSafeInteger(initialCoin) && initialCoin >= 1500 && initialCoin <= 1000000, 'Record an authorized synthetic opening balance per fixture');
const pace = Number(process.env.FOLDED_FIXTURE_PAUSE_MS ?? 4_000);
assert.ok(Number.isInteger(pace) && pace >= 3_000, 'Provisioning must be paced against the staging Auth project');

async function call(url, opts = {}) {
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(25_000), ...opts });
  if (response.status === 429) throw Error('Staging API rate limit reached. Preserve the pool and resume after the provider cooldown.');
  return response;
}
async function manage(path, body) {
  const response = await call(`https://api.supabase.com/v1/projects/${project}${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${managementToken}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(response.ok, `Staging management ${path || 'project'} returned HTTP ${response.status}`);
  return response.json();
}
const sql = query => manage('/database/query', { query, read_only: false });
function data(reply, name) {
  assert.ok(!reply.error, `${name} failed (${reply.error?.status ?? reply.error?.code ?? 'unknown'})`);
  return reply.data;
}
async function proveTargets() {
  const current = await manage('');
  assert.equal(current.id ?? current.ref, project);
  assert.equal(current.name, 'crashout-network-staging');
  const releases = await Promise.all([game, network].map(async host => {
    const res = await call(host + '/.well-known/folded-clearance.json', { cache: 'no-store' });
    assert.equal(res.status, 200);
    const marker = await res.json();
    for (const [key, value] of Object.entries(candidate)) assert.equal(marker[key], value);
    return marker.run;
  }));
  assert.ok(releases[0] && releases[0] === releases[1], 'Staging releases are not paired');
}
function authorize(response) {
  assert.equal(response.status, 302, 'The hosted staging OAuth start failed');
  const location = new URL(response.headers.get('location'));
  assert.equal(location.origin + location.pathname, `${issuer}/oauth/authorize`);
  assert.equal(location.searchParams.get('redirect_uri'), callback);
  const id = location.searchParams.get('client_id');
  assert.ok(uuid.test(id));
  return { id, location, transaction: response.headers.getSetCookie()[0].split(';')[0] };
}
async function gameSession(member, clientId, player) {
  const flow = authorize(await call(`${game}/api/auth/crashout/start`));
  assert.equal(flow.id, clientId);
  const response = await call(flow.location);
  assert.equal(response.status, 302);
  const consent = new URL(response.headers.get('location'));
  assert.equal(consent.origin + consent.pathname, `${network}/oauth/consent`);
  const id = consent.searchParams.get('authorization_id');
  assert.ok(id, 'Staging consent has no authorization reference');
  const details = data(await player.auth.oauth.getAuthorizationDetails(id), 'Load staging OAuth consent');
  const approved = details.redirect_url ? details : data(await player.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true }), 'Approve staging OAuth');
  const returned = new URL(approved.redirect_url);
  assert.equal(returned.origin + returned.pathname, callback);
  const finish = await call(returned, { headers: { cookie: flow.transaction } });
  assert.equal(finish.status, 302);
  const cookie = finish.headers.getSetCookie().find(value => value.startsWith('ftp_account='))?.split(';')[0];
  assert.ok(cookie, 'OAuth did not issue a staging game session');
  const status = await call(`${game}/api/auth/me`, { headers: { cookie } });
  assert.equal(status.status, 200);
  assert.ok((await status.json()).identity?.providerId === member, 'OAuth session belongs to another fixture');
  return cookie;
}

await proveTargets();
const clientId = authorize(await call(`${game}/api/auth/crashout/start`)).id;
const pool = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { scope, accounts: [] };
assert.deepEqual(pool.scope, scope);
assert.ok(pool.accounts.every(member => uuid.test(member.id) && /^ftp_account=[^;\s]+$/.test(member.cookie)));
const hosts = new Set();
for (const { tournaments, tables } of [
  { tournaments: 2, tables: 2 }, { tournaments: 5, tables: 5 }, { tournaments: 10, tables: 10 }, { tournaments: 20, tables: 15 }, approval.soak,
].filter(Boolean)) {
  if (!Number.isInteger(tournaments) || !Number.isInteger(tables) || tournaments < 1 || tournaments > approval.maxTournaments || tables < 1 || tables > approval.maxTables) continue;
  for (let i = 0; i < tournaments; i++) hosts.add(tables * 8 + i * 50);
}
for (let i=pool.accounts.length; i<requested; i++) {
  const tag = randomBytes(6).toString('hex'), email = `progression-${tag}@example.net`, password = randomBytes(32).toString('base64url');
  await sql(`insert into network_economy.staging_auth_fixtures(email,client_id,expires_at)
    values (${literal(email)},${literal(clientId)},now()+interval '8 hours');`);
  const { user } = data(await admin.createUser({ email, password, email_confirm: true,
    app_metadata: { staging_verification: true }, user_metadata: { username: `stage_${tag}` } }), 'Create staging load account');
  assert.ok(uuid.test(user.id));
  const hostOrder = hosts.has(i) ? `insert into public.poker_host_orders(user_id,status,amount_cents,complimentary_reason)
    values (${literal(user.id)},'paid',0,'Isolated hosted capacity fixture');` : '';
  await sql(`begin;
    select network_economy.coin(id,${initialCoin},'test',id,'Final Clearance staging load fixture')
      from public.profiles where id=${literal(user.id)};
    ${hostOrder}
    commit;`);
  const player = createClient(supabase, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    data(await player.auth.signInWithPassword({ email, password }), 'Sign in to staging Auth');
    const cookie = await gameSession(user.id, clientId, player);
    pool.accounts.push({ id: user.id, cookie });
    writeFileSync(`${path}.new`, JSON.stringify(pool), { mode: 0o600 });
    renameSync(`${path}.new`, path);
  } finally { await player.auth.signOut().catch(()=>{}); }
  if (pool.accounts.length % 20 === 0 || pool.accounts.length === requested) console.log(`Provisioned ${pool.accounts.length}/${requested} staging player sessions.`);
  if (i + 1 < requested) await sleep(pace);
}
