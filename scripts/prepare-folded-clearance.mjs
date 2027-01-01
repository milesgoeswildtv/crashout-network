import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const project = 'ehoiimqjovoecqjgpksl';
const database = `https://${project}.supabase.co`;
const worker = 'folded-poker-staging';
const game = `https://${worker}.afterdarklabs.workers.dev`;
const pages = 'crashout-network-staging';
const account = '79ccbd1a6b7972cb51ca01329547a726';
const callback = `${game}/api/auth/crashout/callback`;
const required = name => {
  assert.ok(process.env[name], `Missing ${name}`);
  return process.env[name];
};
const endpoint = (url, options = {}) => fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000), ...options });
const mask = value => { if (process.env.GITHUB_ACTIONS === 'true') console.log(`::add-mask::${value}`); };
const secret = () => randomBytes(32).toString('base64url');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const literal = value => `'${String(value).replaceAll("'", "''")}'`;

async function config() {
  const candidate = JSON.parse(await readFile('folded/wrangler.jsonc', 'utf8'));
  assert.equal(candidate.name, 'blackglass-poker-remaster');
  const { $schema, main, compatibility_date, assets, durable_objects, migrations, observability } = candidate;
  const staging = { $schema, main, compatibility_date, assets, durable_objects, migrations, observability,
    account_id: account, name: worker, workers_dev: true, preview_urls: false, keep_vars: false,
    secrets: { required: ['AUTH_SECRET', 'CRASHOUT_OIDC_CLIENT_ID', 'CRASHOUT_OIDC_CLIENT_SECRET', 'CRASHOUT_POKER_ADAPTER_KEY'] },
    vars: {
      CRASHOUT_OIDC_ISSUER: `${database}/auth/v1`, CRASHOUT_OIDC_REDIRECT_URI: callback,
      CRASHOUT_COIN_GATEWAY: `${database}/functions/v1/network-game-events`,
      CRASHOUT_POKER_HOST_ACCESS_URL: `${database}/functions/v1/poker-host-access`,
      CRASHOUT_TEST_BOTS: 'off', CRASHOUT_MTT_TIMINGS: '1',
    },
  };
  await writeFile('folded/wrangler.staging.json', JSON.stringify(staging, null, 2));
  const marker = { folded: required('FOLDED_CANDIDATE'), network: required('NETWORK_CANDIDATE'), project, run: required('GITHUB_RUN_ID') };
  for (const checkout of ['folded','network']) {
    const path = join(checkout,'dist','.well-known');
    await mkdir(path,{recursive:true});
    await writeFile(join(path,'folded-clearance.json'),JSON.stringify(marker));
  }
}

async function targets() {
  assert.equal(required('CLOUDFLARE_ACCOUNT_ID'), account);
  const root = `https://api.cloudflare.com/client/v4/accounts/${account}`;
  async function inspect(path) {
    const res = await endpoint(root + path, { headers: { authorization: `Bearer ${required('CLOUDFLARE_API_TOKEN')}` } });
    assert.ok(res.ok, `Cloudflare staging target lookup failed HTTP ${res.status}`);
    return (await res.json()).result;
  }
  const [page, current] = await Promise.all([
    inspect(`/pages/projects/${pages}`), inspect(`/workers/scripts/${worker}/settings`),
  ]);
  assert.equal(page.name, pages);
  assert.deepEqual(page.domains, [`${pages}.pages.dev`]);
  assert.equal(page.production_branch, 'staging');
  assert.equal(current.bindings.find(b => b.name === 'CRASHOUT_OIDC_ISSUER')?.text, `${database}/auth/v1`);
}

async function management(path, method = 'GET', body) {
  const res = await endpoint(`https://api.supabase.com/v1/projects/${project}${path}`, {
    method, headers: { authorization: `Bearer ${required('SUPABASE_ACCESS_TOKEN')}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(res.ok, `Supabase staging ${method} ${path || 'project'} returned HTTP ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
const sql = (query, read_only = true) => management('/database/query', 'POST', { query, read_only });

async function auth() {
  const stage = await management('');
  assert.equal(stage.id ?? stage.ref, project);
  assert.equal(stage.name, pages);
  const settings = await management('/config/auth');
  assert.equal(settings.oauth_server_enabled, true);
  assert.equal(settings.disable_signup, true);
  assert.equal(settings.site_url, `https://${pages}.pages.dev`);
  const keys = await management('/api-keys?reveal=true');
  const serverKey = keys.find(k => k.name === 'service_role')?.api_key;
  const publishableKey = keys.find(k => k.api_key?.startsWith('sb_publishable_'))?.api_key;
  assert.ok(serverKey && publishableKey, 'Missing staging Auth API keys');
  mask(serverKey);
  const require = createRequire(resolve('network/package.json'));
  const { createClient } = require('@supabase/supabase-js');
  const admin = createClient(database, serverKey, { auth: { autoRefreshToken: false, persistSession: false } }).auth.admin;
  const name = 'FØLDED Final Clearance Staging';
  const response = await endpoint(`${database}/auth/v1/admin/oauth/clients?page=1&per_page=100`, {
    headers: { apikey: serverKey, authorization: `Bearer ${serverKey}` },
  });
  assert.ok(response.ok, `List staging OAuth clients returned HTTP ${response.status}`);
  const body = await response.json();
  const clients = Array.isArray(body) ? body : body.clients ?? [];
  const matches = clients.filter(client => client.client_name === name);
  assert.ok(matches.length <= 1, 'Expected at most one clearance OAuth client');
  const fixture = matches[0];
  if (fixture) assert.deepEqual(fixture.redirect_uris, [callback]);
  const registration = fixture ? await admin.oauth.regenerateClientSecret(fixture.client_id)
    : await admin.oauth.createClient({ client_name: name, client_uri: game, redirect_uris: [callback], token_endpoint_auth_method: 'client_secret_basic' });
  const client = registration.data;
  assert.ok(!registration.error && uuid.test(client?.client_id) && client.client_secret, 'Staging OAuth registration failed');
  mask(client.client_secret);
  await sql(await readFile(new URL('./staging-auth-fixtures.sql', import.meta.url), 'utf8'), false);
  const accounts = [];
  for (let i = 0; i < 4; i++) {
    const tag = randomBytes(6).toString('hex');
    const email = `progression-${tag}@example.net`;
    const password = secret();
    mask(password);
    await sql(`insert into network_economy.staging_auth_fixtures(email,client_id,expires_at)
      values (${literal(email)},${literal(client.client_id)},now()+interval '2 hours');`, false);
    const created = await admin.createUser({ email, password, email_confirm: true,
      app_metadata: { staging_verification: true }, user_metadata: { username: `stage_${tag}` } });
    const id = created.data.user?.id;
    assert.ok(!created.error && uuid.test(id), `Staging fixture ${i + 1} could not be created (${created.error?.code ?? 'missing user'})`);
    accounts.push({ id, email, password });
  }
  await sql(`begin;
    update network_economy.settings set enabled=true;
    update network_economy.sources set enabled=true where destination='poker';
    select network_economy.save_coin_version(null, jsonb_build_object('version',(network_economy.coin_config()).version,
      'folded_enabled',true,'d_buy_in',50,'a_buy_in',250,'o_buy_in',1500,'min_players',4),'Final Clearance staging');
    select network_economy.coin(id,100,'test',id,'Final Clearance OAuth fixture') from public.profiles
      where id in (${accounts.map(member => literal(member.id)).join(',')});
    commit;`, false);
  const adapterKey = secret();
  mask(adapterKey);
  await management('/secrets','POST',[{ name:'CRASHOUT_POKER_ADAPTER_KEY_SHA256', value:createHash('sha256').update(adapterKey).digest('hex') }]);
  const env = {
    AUTH_SECRET: secret(), CRASHOUT_OIDC_CLIENT_ID: client.client_id, CRASHOUT_OIDC_CLIENT_SECRET: client.client_secret,
    CRASHOUT_POKER_ADAPTER_KEY: adapterKey, FOLDED_OPERATIONS_SECRET: process.env.FOLDED_OPERATIONS_SECRET || secret(),
  };
  mask(env.AUTH_SECRET);
  mask(env.FOLDED_OPERATIONS_SECRET);
  await writeFile(join(required('RUNNER_TEMP'), 'folded-staging-secrets.json'), JSON.stringify(env), { mode: 0o600 });
  await writeFile(join(required('RUNNER_TEMP'), 'folded-staging-fixtures.json'), JSON.stringify({ clientId: client.client_id, publishableKey, accounts }), { mode: 0o600 });
}

async function capacity() {
  assert.equal(process.env.GITHUB_REF, 'refs/heads/ops/folded-staging');
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  const temp = required('RUNNER_TEMP');
  const approvalFile = join(temp, 'folded-staging-capacity-approval.json');
  const fixturesFile = join(temp, 'folded-staging-capacity-players.json');
  const plan = {
    project, approvalReference: `Authorized isolated FØLDED capacity ramp, CI ${required('GITHUB_RUN_ID')}`,
    maxTournaments: 20, maxTables: 15, maxSockets: 1120, maxRequestsInFlight: 64, initialCoinPerFixture: 3000,
  };
  await writeFile(approvalFile, JSON.stringify(plan), { mode: 0o600 });

  const keys = await management('/api-keys?reveal=true');
  const serverKey = keys.find(key => key.name === 'service_role')?.api_key;
  const publishableKey = keys.find(key => key.api_key?.startsWith('sb_publishable_'))?.api_key;
  const stagingSecrets = JSON.parse(await readFile(join(temp, 'folded-staging-secrets.json'), 'utf8'));
  assert.ok(serverKey && publishableKey && stagingSecrets.FOLDED_OPERATIONS_SECRET, 'Missing isolated capacity credentials');
  mask(serverKey);
  mask(stagingSecrets.FOLDED_OPERATIONS_SECRET);
  const env = {
    ...process.env,
    FOLDED_LOAD_APPROVAL_FILE: approvalFile,
    FOLDED_STAGING_FIXTURES_FILE: fixturesFile,
    FOLDED_STAGING_SERVICE_ROLE_KEY: serverKey,
    FOLDED_STAGING_PUBLISHABLE_KEY: publishableKey,
    FOLDED_OPERATIONS_SECRET: stagingSecrets.FOLDED_OPERATIONS_SECRET,
    FOLDED_CANDIDATE_PATH: resolve('folded'),
    FOLDED_NETWORK_CANDIDATE_PATH: resolve('network'),
  };
  const dir = resolve('clearance-runner/scripts/clearance');
  const output = resolve('.clearance-evidence/capacity');
  for (const [script, ...args] of [
    ['hosted-workload.mjs', 'preflight', resolve('.clearance-evidence/capacity-preflight')],
    ['prepare-pool.mjs', String(plan.maxSockets)],
    ['hosted-workload.mjs', 'capacity', output],
  ]) {
    await new Promise((done, reject) => {
      const child = spawn(process.execPath, [join(dir, script), ...args], { env, stdio: 'inherit' });
      child.once('error', reject);
      child.once('exit', (code, signal) => {
        if (code === 0) done();
        else reject(new Error(`${script} stopped (${signal ?? code})`));
      });
    });
  }
}

const run = { config, targets, auth, capacity }[process.argv[2]];
assert.ok(run, 'Choose config, targets, auth, or capacity');
await run();
