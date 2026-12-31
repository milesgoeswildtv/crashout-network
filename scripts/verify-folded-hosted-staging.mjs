import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';

const database = 'https://ehoiimqjovoecqjgpksl.supabase.co';
const issuer = database + '/auth/v1';
const game = 'https://folded-poker-staging.afterdarklabs.workers.dev';
const callback = game + '/api/auth/crashout/callback';
const consentSite = 'https://crashout-network-staging.pages.dev';
const workerSecrets = join(process.env.RUNNER_TEMP, 'folded-staging-secrets.json');
const fixtureFile = join(process.env.RUNNER_TEMP, 'folded-staging-fixtures.json');
const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };

function request(url, options) {
  return fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...options });
}

function authData({ data, error }, operation) {
  if (error) throw new Error(`${operation} failed (${error.code ?? error.status ?? error.name})`);
  return data;
}

async function configureAuth() {
  const oidcUrl = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  oidcUrl.searchParams.set('audience', 'folded-staging-bootstrap-v1');
  const identity = await request(oidcUrl, {
    headers: { authorization: 'Bearer ' + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN },
  });
  assert.equal(identity.status, 200, 'GitHub staging identity could not be issued');
  const { value } = await identity.json();
  const provisioned = await request(database + '/functions/v1/folded-test-bootstrap', {
    method: 'POST', headers: { authorization: 'Bearer ' + value },
  });
  const config = await provisioned.json();
  assert.equal(provisioned.status, 200, config.error ?? 'Staging fixture setup failed');
  assert.equal(config.fixture.length,4);
  for (const secret of [config.clientSecret,config.adapterKey,...config.fixture.map(item=>item.password)]) {
    assert.equal(typeof secret,'string');
    console.log(`::add-mask::${secret}`);
  }
  const authSecret = randomBytes(32).toString('base64url');
  console.log(`::add-mask::${authSecret}`);
  await writeFile(workerSecrets,JSON.stringify({
    AUTH_SECRET:authSecret,
    CRASHOUT_OIDC_CLIENT_ID:config.clientId,
    CRASHOUT_OIDC_CLIENT_SECRET:config.clientSecret,
    CRASHOUT_POKER_ADAPTER_KEY:config.adapterKey,
  }),{mode:0o600});
  await writeFile(fixtureFile,JSON.stringify({
    clientId:config.clientId,publishableKey:config.publishableKey,accounts:config.fixture,
  }),{mode:0o600});
  console.log('Provisioned four isolated staging fixture accounts.');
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


async function verifyMatch() {
  const config = JSON.parse(await readFile(fixtureFile,'utf8'));
  const fixtures = [];
  try {
    const readinessDeadline = Date.now() + 60_000;
    let ready = false;
    while (!ready && Date.now() < readinessDeadline) {
      const health = await request(game + '/api/health').catch(() => null);
      ready = !!health?.ok && (await health.json().catch(() => null))?.ok === true;
      if (!ready) await sleep(2_000);
    }
    assert(ready, 'Staging Worker did not become ready');
    for (const account of config.accounts) {
      const player = createClient(database,config.publishableKey,authOptions);
      const fixture = {player};
      fixtures.push(fixture);
      authData(await player.auth.signInWithPassword({ email:account.email,password:account.password }),
        'Sign in to staging Supabase Auth');
      fixture.cookie = await openGameSession(player,config.clientId);
      assert.equal((await gameRequest(fixture.cookie,'/api/coin-wallet')).balance,100);
    }
    console.log('Staging OAuth and four centralized wallet reads passed.');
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
    for (const fixture of fixtures) {
      if (fixture.cookie) await gameRequest(fixture.cookie,'/api/auth/logout',{}).catch(()=>{});
      await fixture.player.auth.signOut();
    }
  }
}

const operations = { 'configure-auth':configureAuth, 'verify-match':verifyMatch };
const run = operations[process.argv[2]];
if (!run) throw new Error('Choose a FØLDED staging operation');
await run();
