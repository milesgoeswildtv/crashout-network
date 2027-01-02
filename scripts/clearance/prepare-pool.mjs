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
const interruptedPath = process.argv[3];
assert.ok(process.argv.length <= 4, 'Usage: prepare-pool.mjs COUNT [ACTIVE_WAVE_CHECKPOINT]');
const interrupted = interruptedPath ? JSON.parse(readFileSync(resolve(interruptedPath), 'utf8')) : null;
const combined = approval.maxTournaments * 50 + approval.maxTables * 8;
assert.ok(Number.isInteger(requested) && requested > 0 && requested <= Math.min(1120, combined, approval.maxSockets), 'Requested pool exceeds approved staging size');
const initialCoin = approval.initialCoinPerFixture;
assert.ok(Number.isSafeInteger(initialCoin) && initialCoin >= 1500 && initialCoin <= 1000000, 'Record an authorized synthetic opening balance per fixture');
const pace = Number(process.env.FOLDED_FIXTURE_PAUSE_MS ?? 4_000);
assert.ok(Number.isInteger(pace) && pace >= 3_000, 'Staging fixture starts must be at least three seconds apart');

const transient = new Set([408, 500, 502, 503, 504, 520, 522, 524]);

async function retry(label, operation) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const networkFailure = error.name === 'TimeoutError' || error.name === 'AbortError' ||
        (error instanceof TypeError && error.message === 'fetch failed');
      if (attempt === 4 || (!networkFailure && !error.retryable)) throw error;
      const wait = Math.max(3000 * attempt, error.retryAfterMs ?? 0);
      console.log(`${label} had a transient failure. Retrying in ${wait / 1000}s (${attempt}/3).`);
      await sleep(wait);
    }
  }
}

async function call(url, opts = {}) {
  const timeout = AbortSignal.timeout(25_000);
  const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
  const response = await fetch(url, { redirect: 'manual', ...opts, signal });
  const retryAfter = response.headers.get('Retry-After');
  const retryAfterMs = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : null;
  if (response.status === 429 || transient.has(response.status)) {
    await response.body?.cancel();
    throw Object.assign(Error(`Staging provider returned HTTP ${response.status} for ${new URL(url).pathname}`), {
      retryable: response.status !== 429 || (retryAfterMs !== null && retryAfterMs <= 60_000), retryAfterMs,
    });
  }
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
  if (reply.error) {
    throw Object.assign(Error(`${name} failed (${reply.error.status ?? reply.error.code ?? 'unknown'})`), {
      retryable: transient.has(reply.error.status) || reply.error.name === 'AuthRetryableFetchError',
    });
  }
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

await retry('Verify paired staging deployments', proveTargets);
const clientId = await retry('Start staging OAuth', async () => authorize(await call(`${game}/api/auth/crashout/start`)).id);
const pool = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { scope, accounts: [] };
assert.deepEqual(pool.scope, scope);
assert.ok(pool.accounts.every(member => uuid.test(member.id) && /^ftp_account=[^;\s]+$/.test(member.cookie)));
assert.equal(new Set(pool.accounts.map(member => member.id)).size, pool.accounts.length);
if (pool.pending) {
  assert.equal(pool.pending.index, pool.accounts.length);
  assert.equal(pool.pending.clientId, clientId);
  assert.match(pool.pending.tag, /^[0-9a-f]{12}$/);
  assert.match(pool.pending.password, /^[A-Za-z0-9_-]{43}$/);
}
const hosts = new Set();
for (const { tournaments, tables } of [
  { tournaments: 2, tables: 2 }, { tournaments: 5, tables: 5 }, { tournaments: 10, tables: 10 }, { tournaments: 20, tables: 15 }, approval.soak,
].filter(Boolean)) {
  if (!Number.isInteger(tournaments) || !Number.isInteger(tables) || tournaments < 1 || tournaments > approval.maxTournaments || tables < 1 || tables > approval.maxTables) continue;
  for (let i = 0; i < tournaments; i++) hosts.add(tables * 8 + i * 50);
}
function checkpoint() {
  writeFileSync(`${path}.new`, JSON.stringify(pool), { mode: 0o600 });
  renameSync(`${path}.new`, path);
}

async function restoreFixtureSessions() {
  const { folded, network: networkRevision } = candidate;
  assert.deepEqual(interrupted.revisions, { folded, network: networkRevision });
  const ids = interrupted.previous.map(([id]) => id);
  assert.equal(ids.length, requested, 'The checkpoint must contain the requested fixture count');
  assert.equal(new Set(ids).size, ids.length, 'The checkpoint has duplicate fixtures');
  assert.ok(ids.every(id => typeof id === 'string' && uuid.test(id)));
  assert.ok(!pool.pending && pool.accounts.length <= requested, 'Use a separate private manifest for renewal');
  const users = await retry('Read interrupted staging fixture identities', () => sql(`
    select u.id, u.email from auth.users u
      join network_economy.staging_auth_fixtures f on f.email = u.email and f.client_id = ${literal(clientId)}
    where u.id in (${ids.map(literal).join(',')})
      and u.raw_app_meta_data->>'staging_verification' = 'true'
      and u.email ~ '^progression-[a-f0-9]{12}@example[.]net$'
    order by u.created_at, u.id;`));
  assert.equal(users.length, requested, 'A recovery identity is missing or outside the staged synthetic pool');
  const byId = new Map(users.map(user => [user.id, user]));
  // Older checkpoints used the sequential fixture creation order without persisting the roster.
  const roster = interrupted.roster ?? users.map(user => user.id);
  assert.equal(roster.length, requested);
  assert.equal(new Set(roster).size, roster.length);
  assert.ok(roster.every(id => byId.has(id)));
  assert.ok(pool.accounts.every(({ id }, index) => roster[index] === id), 'The renewal manifest belongs to another wave');
  await retry('Renew the staging fixture allowlist', () => sql(`
    update network_economy.staging_auth_fixtures set expires_at = now() + interval '8 hours'
    where client_id = ${literal(clientId)} and email in (${users.map(({ email }) => literal(email)).join(',')});`));
  for (let i = pool.accounts.length; i < roster.length; i++) {
    const beganAt = Date.now();
    const { id, email } = byId.get(roster[i]);
    const cookie = await retry('Renew a hosted OAuth fixture session', async () => {
      const player = createClient(supabase, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
      try {
        const password = randomBytes(32).toString('base64url');
        const updated = data(await admin.updateUserById(id, { password }), 'Renew the synthetic fixture password');
        assert.equal(updated.user?.id, id, 'Password renewal returned another fixture');
        const session = data(await player.auth.signInWithPassword({ email, password }), 'Verify staging sign-in');
        assert.equal(session.user?.id, id, 'Renewed staging login belongs to another account');
        return await gameSession(id, clientId, player);
      } finally {
        await player.auth.signOut().catch(() => {});
      }
    });
    pool.accounts.push({ id, cookie });
    checkpoint();
    if (pool.accounts.length % 20 === 0 || pool.accounts.length === requested) console.log(`Renewed ${pool.accounts.length}/${requested} staging player sessions.`);
    if (i + 1 < roster.length) await sleep(Math.max(0, pace - (Date.now() - beganAt)));
  }
}

async function provisionFixtureSessions() {
  for (let i = pool.accounts.length; i < requested; i++) {
    const beganAt = Date.now();
    pool.pending ??= { index: i, clientId, tag: randomBytes(6).toString('hex'), password: randomBytes(32).toString('base64url') };
    checkpoint();
    const { tag, password } = pool.pending;
    const email = `progression-${tag}@example.net`;
    await retry('Reserve the staging fixture login', () => sql(`insert into network_economy.staging_auth_fixtures(email,client_id,expires_at)
      values (${literal(email)},${literal(clientId)},now()+interval '8 hours')
      on conflict (email) do update set expires_at = excluded.expires_at
      where network_economy.staging_auth_fixtures.client_id = excluded.client_id;`));
    const user = await retry('Create or recover the staging fixture identity', async () => {
      const [existing] = await sql(`select id, raw_app_meta_data->>'staging_verification' as fixture
        from auth.users where email = ${literal(email)};`);
      if (existing) {
        assert.equal(existing.fixture, 'true', 'The reserved email belongs to a different account');
        return existing;
      }
      return data(await admin.createUser({ email, password, email_confirm: true,
        app_metadata: { staging_verification: true }, user_metadata: { username: `stage_${tag}` } }), 'Create staging load account').user;
    });
    assert.ok(uuid.test(user.id));
    const hostOrder = hosts.has(i) ? `insert into public.poker_host_orders(user_id,status,amount_cents,complimentary_reason)
      values (${literal(user.id)},'paid',0,'Isolated hosted capacity fixture')
      on conflict (user_id) where status in ('pending','paid') do nothing;` : '';
    await retry('Seed the staging fixture wallet and hosting entitlement', () => sql(`begin;
      select network_economy.coin(id,${initialCoin},'test',id,'Final Clearance staging load fixture')
        from public.profiles where id=${literal(user.id)};
      ${hostOrder}
      commit;`));
    const cookie = await retry('Complete the staging fixture OAuth session', async () => {
      const player = createClient(supabase, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
      try {
        data(await player.auth.signInWithPassword({ email, password }), 'Sign in to staging Auth');
        return await gameSession(user.id, clientId, player);
      } finally {
        await player.auth.signOut().catch(() => {});
      }
    });
    pool.accounts.push({ id: user.id, cookie });
    delete pool.pending;
    checkpoint();
    if (pool.accounts.length % 20 === 0 || pool.accounts.length === requested) console.log(`Provisioned ${pool.accounts.length}/${requested} staging player sessions.`);
    if (i + 1 < requested) await sleep(Math.max(0, pace - (Date.now() - beganAt)));
  }
}

if (interrupted) await restoreFixtureSessions();
else await provisionFixtureSessions();
