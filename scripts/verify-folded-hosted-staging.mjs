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
const game = 'https://folded-poker-staging.afterdarklabs.workers.dev';
const callback = `${game}/api/auth/crashout/callback`;
const pagesProject = 'crashout-network-staging';
const consentSite = `https://${pagesProject}.pages.dev`;
const clientName = 'FØLDED Staging';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const privateFile = join(process.env.RUNNER_TEMP ?? '/tmp', 'folded-staging-secrets.json');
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

async function stagingOAuthClients(serverKey) {
  const deadline = Date.now() + 120_000;
  const fetchClients = async () => {
    const response = await request(`${issuer}/admin/oauth/clients?page=1&per_page=100`, {
      headers: { apikey: serverKey, authorization: `Bearer ${serverKey}` },
    });
    const data = await response.json();
    return { response, data };
  };
  let result = await fetchClients();
  while (!result.response.ok && (result.data.code ?? result.data.error_code) === 'feature_disabled' && Date.now() < deadline) {
    await sleep(5_000);
    result = await fetchClients();
  }
  assert(result.response.ok, `The staging OAuth clients endpoint returned HTTP ${result.response.status}`);
  const body = result.data;
  // GoTrue omits the clients property when no OAuth client has been registered.
  const clients = Array.isArray(body) ? body : body?.clients ?? (body && Object.keys(body).length === 0 ? [] : null);
  assert(Array.isArray(clients), 'The staging OAuth clients endpoint did not return a client list');
  assert(Number(result.response.headers.get('x-total-count')) <= 100, 'The staging project has more than 100 OAuth clients');
  return clients;
}

async function configureAuth() {
  const keys = await projectKeys();
  const jwks = await request(`${issuer}/.well-known/jwks.json`);
  assert(jwks.ok && (await jwks.json()).keys.some(({ alg }) => ['ES256', 'RS256'].includes(alg)),
    'The staging OAuth issuer requires an asymmetric signing key');
  const settings = await management('/config/auth');
  assert.equal(settings.site_url, consentSite, 'Expected the staging consent site');
  assert.equal(settings.oauth_server_enabled, true, 'Enable OAuth on the dedicated staging project');
  const serverKey = projectKey(keys, 'service_role');
  mask(serverKey);
  const admin = createClient(database, serverKey, authOptions).auth.admin;
  const clients = await stagingOAuthClients(serverKey);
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
  assert.match(client.client_id, uuid, 'Expected a registered OAuth client ID');
  assert(client.client_secret, 'Expected confidential OAuth credentials');
  const fixtureSql = await readFile(new URL('./staging-auth-fixtures.sql', import.meta.url), 'utf8');
  await queryDatabase(fixtureSql, false);
  const adapterKey = randomBytes(32).toString('base64url');
  const digest = createHash('sha256').update(adapterKey).digest('hex');
  mask(client.client_secret);
  mask(adapterKey);
  mask(digest);
  await management('/secrets', 'POST', [{ name: 'CRASHOUT_POKER_ADAPTER_KEY_SHA256', value: digest }]);
  await writeFile(privateFile, JSON.stringify({
    CRASHOUT_OIDC_CLIENT_ID: client.client_id,
    CRASHOUT_OIDC_CLIENT_SECRET: client.client_secret,
    CRASHOUT_POKER_ADAPTER_KEY: adapterKey,
    AUTH_SECRET: randomBytes(32).toString('base64url'),
  }), { mode: 0o600 });
}

async function verificationClients() {
  const keys = await projectKeys();
  const serverKey = projectKey(keys, 'service_role');
  mask(serverKey);
  const admin = createClient(database, serverKey, authOptions).auth.admin;
  const createPlayer = () => createClient(database, projectKey(keys, 'default'), authOptions);
  const secrets = JSON.parse(await readFile(privateFile, 'utf8'));
  return { admin, createPlayer, secrets };
}

function queryDatabase(query, readOnly = true) {
  return management('/database/query', 'POST', { query, read_only: readOnly });
}

async function createTestMember(admin, player, clientId) {
  assert.match(clientId, uuid);
  const unique = randomBytes(6).toString('hex');
  const email = `progression-${unique}@example.net`;
  const password = randomBytes(24).toString('base64url');
  mask(password);
  await queryDatabase(`insert into network_economy.staging_auth_fixtures (email,client_id,expires_at)
    values ('${email}','${clientId}',now()+interval '2 hours');`, false);
  const { user } = authData(await admin.createUser({ email, password, email_confirm: true,
    app_metadata: { staging_verification: true },
    user_metadata: { username: `stage_${unique}` } }), 'Create staging test account');
  try {
    authData(await player.auth.signInWithPassword({ email, password }), 'Sign in to hosted staging Auth');
  } catch (error) {
    await admin.deleteUser(user.id);
    throw error;
  }
  return user.id;
}

async function openGameSession(player, clientId) {
  const start = await request(`${game}/api/auth/crashout/start`);
  assert.equal(start.status, 302);
  const authorization = new URL(start.headers.get('location'));
  assert.equal(authorization.origin + authorization.pathname, `${issuer}/oauth/authorize`);
  assert.equal(authorization.searchParams.get('client_id'), clientId);
  const flow = start.headers.getSetCookie()[0].split(';')[0];

  const authorizationResponse = await request(authorization);
  assert.equal(authorizationResponse.status, 302, 'Supabase rejected the staged OAuth authorization request');
  const consent = new URL(authorizationResponse.headers.get('location'));
  assert.equal(consent.origin + consent.pathname, `${consentSite}/oauth/consent`);
  const consentId = consent.searchParams.get('authorization_id');
  assert(consentId, 'The hosted OAuth server did not create an authorization');
  // Loading consent details binds the pending authorization to the signed-in user.
  const details = authData(await player.auth.oauth.getAuthorizationDetails(consentId), 'Load staging OAuth consent');
  if (!details.redirect_url) {
    assert.equal(details.authorization_id, consentId);
    assert.equal(details.redirect_uri, callback);
  }
  const approved = details.redirect_url ? details : authData(
    await player.auth.oauth.approveAuthorization(consentId, { skipBrowserRedirect: true }), 'Approve staging OAuth consent');
  const returnUrl = new URL(approved.redirect_url);
  assert.equal(returnUrl.origin + returnUrl.pathname, callback);
  const result = await request(returnUrl, { headers: { cookie: flow } });
  assert.equal(result.status, 302);
  assert.equal(result.headers.get('location'), '/', 'The Worker rejected the hosted OAuth callback');
  const session = result.headers.getSetCookie().find((cookie) => cookie.startsWith('ftp_account='))?.split(';')[0];
  assert(session, 'The Worker did not create a session');
  const status = await request(`${game}/api/auth/me`, { headers: { cookie: session } });
  assert(status.ok && (await status.json()).identity, 'The Worker did not recognize the hosted OAuth session');
  return session;
}


async function gameRequest(cookie, path, payload, expected = 200) {
  const response = await request(game + path, {
    method: payload === undefined ? 'GET' : 'POST',
    headers: { cookie, origin: game, 'content-type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const result = await response.json();
  assert.equal(response.status, expected, `${path.split('?')[0]}: ${result.error || response.status}`);
  return result;
}

async function setFolded(enabled) {
  await queryDatabase(`select network_economy.save_coin_version(null,
    jsonb_build_object('version',(network_economy.coin_config()).version,'folded_enabled',${enabled}),
    'FØLDED staged verification');`, false);
}

async function verifyMatch() {
  const { admin, createPlayer, secrets } = await verificationClients();
  const fixtures = [];
  const original = (await queryDatabase(`select
    (select enabled from network_economy.settings limit 1) as economy,
    (select enabled from network_economy.sources where destination='poker') as poker,
    (network_economy.coin_config()).folded_enabled as folded;`))[0];
  try {
    await queryDatabase("update network_economy.settings set enabled=true; update network_economy.sources set enabled=true where destination='poker';", false);
    await setFolded(true);
    const stageCheck = await request(game + '/api/health');
    assert.equal(stageCheck.status, 200);
    const checkout = await request(database + '/functions/v1/poker-host-checkout');
    assert.equal(checkout.status, 200);
    const offer = await checkout.json();
    assert.deepEqual(offer.offer, { amount: 500, currency: 'usd' });
    console.log('Staging $5 offer is deployed. Checkout availability:', offer.available);
    for (let index=0; index<4; index++) {
      const player = createPlayer();
      const user = await createTestMember(admin, player, secrets.CRASHOUT_OIDC_CLIENT_ID);
      assert.match(user, uuid);
      const fixture = { player, user };
      fixtures.push(fixture);
      await queryDatabase(`select network_economy.coin('${user}',100,'test','${randomUUID()}','Temporary FØLDED staging balance');`, false);
      fixture.cookie = await openGameSession(player, secrets.CRASHOUT_OIDC_CLIENT_ID);
      assert.equal((await gameRequest(fixture.cookie, '/api/coin-wallet')).balance, 100);
    }
    const [host, ...guests] = fixtures;
    const terms = await gameRequest(host.cookie, '/api/tables/coin-terms');
    assert.deepEqual(terms.buy_ins, { d: 50, a: 250, o: 1500 });
    assert.equal(terms.min_players, fixtures.length);
    await gameRequest(host.cookie, '/api/tournaments', {}, 403);

    const room = await gameRequest(host.cookie,'/api/tables',{coinTier:'d',coinQuote:50,requestId:randomUUID()});
    const path = '/api/tables/' + room.code;
    assert.match(room.code, /^[A-Z0-9]{6}$/);
    host.token = room.token;
    const listed = await gameRequest(guests[0].cookie,'/api/hosted-games?kind=table');
    assert.ok(listed.games.some(table => table.code === room.code && table.seated === 1 && table.fundedPot === 50));
    for (const guest of guests) {
      const entry = await gameRequest(guest.cookie,path+'/entry');
      assert.equal(entry.balance,100);
      assert.equal(entry.table.startingChips,50);
      guest.token = (await gameRequest(guest.cookie,path+'/join',{coinQuote:50})).token;
      assert.equal((await gameRequest(guest.cookie,path+'/join',{coinQuote:50})).token,guest.token);
    }
    const snapshots = await Promise.all(fixtures.map(item=>gameRequest(item.cookie,path+'?token='+item.token)));
    fixtures.forEach((item,i)=>{ item.seat=snapshots[i].viewer.id; });
    const action = (item,type) => gameRequest(item.cookie,path+'/action',{type,token:item.token});
    await action(host,'start');
    assert.equal((await gameRequest(host.cookie,path+'?token='+host.token)).coinTable.fundedPot,200);
    let result;
    const deadline = Date.now() + 240000;
    while (Date.now() < deadline) {
      result = await gameRequest(host.cookie,path+'?token='+host.token);
      if (result.street === 'finished' && result.coinTable.finalized === 'settled') break;
      const current = fixtures.find(item=>item.seat === result.players.find(p=>p.turn)?.id);
      if (!current) { await sleep(650); continue; }
      const turn = current===host ? result : await gameRequest(current.cookie,path+'?token='+current.token);
      await action(current, turn.canAllIn ? 'allin' : turn.toCall > 0 ? 'call' : 'check');
    }
    assert.equal(result?.coinTable?.finalized,'settled');
    assert.deepEqual(result.coinTable.prizes.slice(0,3).map(item=>item.coin),[125,50,25]);
    for (const player of fixtures) {
      const finish = result.players.find(item=>item.id===player.seat).finishPlace;
      const wallet = await gameRequest(player.cookie,'/api/coin-wallet');
      assert.equal(wallet.balance,50+([125,50,25,0][finish-1]));
    }
    const canceled = await gameRequest(host.cookie,'/api/tables',{coinTier:'d',coinQuote:50,requestId:randomUUID()});
    await gameRequest(host.cookie,'/api/tables/'+canceled.code+'/action',{type:'cancelCoin',token:canceled.token});
    const refund = await gameRequest(host.cookie,'/api/tables/'+canceled.code+'?token='+canceled.token);
    assert.equal(refund.coinTable.finalized,'cancelled');
    const hostFinish = result.players.find(item=>item.id===host.seat).finishPlace;
    assert.equal((await gameRequest(host.cookie,'/api/coin-wallet')).balance, 50+([125,50,25,0][hostFinish-1]));
    console.log('Hosted FØLDED OAuth, tier quote, immediate listing, repeated seating, completed funded match, and cancellation refund passed.');
  } finally {
    await setFolded(original.folded);
    await queryDatabase(`update network_economy.settings set enabled=${original.economy};
      update network_economy.sources set enabled=${original.poker} where destination='poker';`, false);
    for (const item of fixtures) await item.player.auth.signOut();
  }
}

const operations = { 'configure-auth': configureAuth, 'verify-match': verifyMatch };
const operation = operations[process.argv[2]];
if (!operation) throw new Error('Choose a FØLDED staging operation');
await operation();
