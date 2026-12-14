import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';

const projectRef = 'ehoiimqjovoecqjgpksl';
const database = `https://${projectRef}.supabase.co`;
const issuer = `${database}/auth/v1`;
const edgeUrl = `${database}/functions/v1/network-game-events`;
const game = 'https://killer-among-us-staging.afterdarklabs.workers.dev';
const callback = `${game}/api/auth/network/callback`;
const pagesProject = 'crashout-network-staging';
const consentSite = `https://${pagesProject}.pages.dev`;
const accountId = '79ccbd1a6b7972cb51ca01329547a726';
const clientName = 'KILLEЯ AMØNG US Staging';
const privateFile = join(process.env.RUNNER_TEMP ?? '/tmp', 'crashout-staging-secrets.json');
const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function mask(value) {
  if (process.env.GITHUB_ACTIONS === 'true') console.log(`::add-mask::${value}`);
}

async function request(url, options) {
  return fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...options });
}

async function management(path, method = 'GET', data) {
  const response = await request(`https://api.supabase.com/v1/projects/${projectRef}${path}`, {
    method,
    headers: { authorization: `Bearer ${required('SUPABASE_ACCESS_TOKEN')}`, 'content-type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!response.ok) {
    const kind = response.headers.get('content-type') ?? '';
    let scope = '';
    if (response.status === 403 && path === '') {
      const listing = await request('https://api.supabase.com/v1/projects', {
        headers: { authorization: `Bearer ${required('SUPABASE_ACCESS_TOKEN')}` },
      });
      scope = `; project inventory HTTP ${listing.status}`;
      if (listing.ok) {
        const projects = await listing.json();
        if (Array.isArray(projects)) {
          scope += projects.some(({ ref, id }) => ref === projectRef || id === projectRef)
            ? ', staging project visible' : ', staging project absent for this token';
        }
      }
    }
    throw new Error(`Supabase ${method} ${path || 'project'} returned HTTP ${response.status} (${kind})${scope}`);
  }
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}

async function projectKeys() {
  const project = await management('');
  assert(project.id === projectRef || project.ref === projectRef, 'Unexpected Supabase project');
  assert.equal(project.name, pagesProject, 'Expected the dedicated staging Supabase project');
  return management('/api-keys?reveal=true');
}

function projectKey(keys, name) {
  const key = keys.find((entry) => entry.name === name)?.api_key;
  if (!key) throw new Error(`Supabase did not return the staging ${name} key`);
  return key;
}

function authData({ data, error }, operation) {
  if (error) throw new Error(`${operation} failed (${error.code ?? error.status ?? error.name})`);
  return data;
}

async function stagingOAuthClients(admin) {
  const deadline = Date.now() + 120_000;
  let response = await admin.oauth.listClients({ perPage: 100 });
  while (response.error?.code === 'feature_disabled' && Date.now() < deadline) {
    await sleep(5_000);
    response = await admin.oauth.listClients({ perPage: 100 });
  }
  return authData(response, 'List staging OAuth clients after enabling the OAuth server').clients;
}

async function ensurePagesProject() {
  assert.equal(required('CLOUDFLARE_ACCOUNT_ID'), accountId);
  const headers = { authorization: `Bearer ${required('CLOUDFLARE_API_TOKEN')}`, 'content-type': 'application/json' };
  const projects = `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects`;
  let response = await request(`${projects}/${pagesProject}`, { headers });
  if (response.status === 404) {
    response = await request(projects, { method: 'POST', headers, body: JSON.stringify({
      name: pagesProject,
      production_branch: 'staging',
    }) });
  }
  if (!response.ok) throw new Error(`Cloudflare Pages staging project request returned HTTP ${response.status}`);
  const { result } = await response.json();
  assert.equal(result.name, pagesProject);
  assert.equal(result.subdomain, new URL(consentSite).hostname);
  assert.equal(result.production_branch, 'staging');
  assert(!result.source, 'Expected a direct-upload staging Pages project');
}

async function configureAuth() {
  const keys = await projectKeys();
  const jwks = await request(`${issuer}/.well-known/jwks.json`);
  assert(jwks.ok && (await jwks.json()).keys.some(({ alg }) => ['ES256', 'RS256'].includes(alg)),
    'The staging OAuth issuer requires an asymmetric signing key');
  const settings = {
    site_url: consentSite,
    disable_signup: true,
    external_email_enabled: true,
    hook_custom_access_token_enabled: true,
    hook_custom_access_token_uri: 'pg-functions://postgres/public/custom_access_token_hook',
    oauth_server_enabled: true,
    oauth_server_authorization_path: '/oauth/consent',
    oauth_server_allow_dynamic_registration: false,
  };
  const current = await management('/config/auth');
  if (Object.entries(settings).some(([name, value]) => current[name] !== value)) {
    await management('/config/auth', 'PATCH', settings);
  }
  const saved = await management('/config/auth');
  for (const [name, value] of Object.entries(settings)) {
    assert.equal(saved[name], value, `The staging Auth setting ${name} did not persist`);
  }
  const serverKey = projectKey(keys, 'service_role');
  mask(serverKey);
  const admin = createClient(database, serverKey, authOptions).auth.admin;
  const clients = await stagingOAuthClients(admin);
  const matching = clients.filter((client) => client.client_name === clientName);
  assert(matching.length < 2, 'More than one OAuth client uses the staging game name');
  const existing = matching[0];
  let registration;
  if (existing) {
    assert.deepEqual(existing.redirect_uris, [callback], 'Expected this staging Worker as the only registered callback');
    assert.equal(existing.token_endpoint_auth_method, 'client_secret_basic');
    registration = await admin.oauth.regenerateClientSecret(existing.client_id);
  } else {
    registration = await admin.oauth.createClient({
      client_name: clientName,
      client_uri: game,
      redirect_uris: [callback],
      token_endpoint_auth_method: 'client_secret_basic',
    });
  }
  const client = authData(registration, 'Register the staging OAuth client');
  assert(client.client_id && client.client_secret, 'Expected confidential OAuth credentials');
  const adapterKey = randomBytes(32).toString('base64url');
  const digest = createHash('sha256').update(adapterKey).digest('hex');
  mask(client.client_secret);
  mask(adapterKey);
  mask(digest);
  await management('/secrets', 'POST', [{ name: 'CRASHOUT_KILLER_AMONG_US_ADAPTER_KEY_SHA256', value: digest }]);
  await writeFile(privateFile, JSON.stringify({
    CRASHOUT_OIDC_CLIENT_ID: client.client_id,
    CRASHOUT_OIDC_CLIENT_SECRET: client.client_secret,
    NETWORK_PROGRESSION_ADAPTER_KEY: adapterKey,
  }), { mode: 0o600 });
}

async function verify() {
  const keys = await projectKeys();
  const serverKey = projectKey(keys, 'service_role');
  mask(serverKey);
  const admin = createClient(database, serverKey, authOptions).auth.admin;
  const player = createClient(database, projectKey(keys, 'default'), authOptions).auth;
  const secrets = JSON.parse(await readFile(privateFile, 'utf8'));

  const health = await request(`${game}/api/health`);
  assert(health.ok && (await health.json()).hostedPlaytest, 'Staging game did not report the hosted playtest');
  const site = await request(`${consentSite}/oauth/consent`);
  assert(site.ok && (await site.text()).includes('<div id="root">'), 'Staging consent route did not serve the site');
  assert.equal((await request(edgeUrl, { method: 'POST', body: '{}' })).status, 401);
  const adapter = await request(edgeUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-crashout-destination': 'killer-among-us',
      'x-crashout-adapter-key': secrets.NETWORK_PROGRESSION_ADAPTER_KEY,
    },
    body: JSON.stringify({ operation: 'entitlements', player: randomUUID() }),
  });
  assert.equal(adapter.status, 404, 'A signed entitlement request for an unknown account must reach the staging database');

  const unique = randomBytes(6).toString('hex');
  const email = `progression-${unique}@example.net`;
  const password = randomBytes(24).toString('base64url');
  mask(password);
  const { user } = authData(await admin.createUser({ email, password, email_confirm: true,
    user_metadata: { username: `stage_${unique}` } }), 'Create disposable staging account');
  try {
    authData(await player.signInWithPassword({ email, password }), 'Sign in to the hosted staging Auth project');
    const start = await request(`${game}/api/auth/network/start`);
    assert.equal(start.status, 302);
    const authorization = new URL(start.headers.get('location'));
    assert.equal(authorization.origin + authorization.pathname, `${issuer}/oauth/authorize`);
    assert.equal(authorization.searchParams.get('client_id'), secrets.CRASHOUT_OIDC_CLIENT_ID);
    const flow = start.headers.getSetCookie()[0].split(';')[0];

    const authorizationResponse = await request(authorization);
    assert.equal(authorizationResponse.status, 302, 'Supabase rejected the staged OAuth authorization request');
    const consent = new URL(authorizationResponse.headers.get('location'));
    assert.equal(consent.origin + consent.pathname, `${consentSite}/oauth/consent`);
    const consentId = consent.searchParams.get('authorization_id');
    assert(consentId, 'The hosted OAuth server did not create an authorization');
    const approved = authData(await player.oauth.approveAuthorization(consentId, { skipBrowserRedirect: true }), 'Approve staging OAuth consent');
    const returnUrl = new URL(approved.redirect_url);
    assert.equal(returnUrl.origin + returnUrl.pathname, callback);
    const result = await request(returnUrl, { headers: { cookie: flow } });
    assert.equal(result.status, 302);
    assert.equal(result.headers.get('location'), '/', 'The Worker rejected the hosted OAuth callback');
    const session = result.headers.getSetCookie().find((cookie) => cookie.startsWith('__Host-kau-session='));
    assert(session, 'The Worker did not create a session');
    const status = await request(`${game}/api/auth/session`, { headers: { cookie: session.split(';')[0] } });
    assert(status.ok && (await status.json()).player, 'The Worker did not recognize the hosted OAuth session');
    console.log('Hosted staging site, Worker, OAuth callback, and adapter authentication passed.');
  } finally {
    await player.signOut();
    authData(await admin.deleteUser(user.id), 'Remove the disposable staging smoke-test account');
  }
}

const operations = { 'pages-project': ensurePagesProject, 'configure-auth': configureAuth, verify };
const operation = operations[process.argv[2]];
if (!operation) throw new Error('Choose a staging deployment operation');
await operation();
