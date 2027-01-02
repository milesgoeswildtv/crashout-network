import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { Agent } from 'node:https';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const FOLDED = 'https://folded-poker-staging.afterdarklabs.workers.dev';
const NETWORK = 'https://crashout-network-staging.pages.dev';
const PROJECT = 'ehoiimqjovoecqjgpksl';
const SUPABASE = `https://${PROJECT}.supabase.co`;
const revisions = { folded: 'dec49585b78f088cecf5b3284761526b04542276', network: '280bd94440b4bef2f6e7131caa66c0d3f0b9a602' };
const identifier = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const [mode, directory, pilotTournamentCount = '2'] = process.argv.slice(2);
assert.ok(['preflight', 'pilot', 'capacity', 'soak', 'recover'].includes(mode) && directory,
  'Usage: hosted-workload.mjs preflight|pilot|capacity|soak|recover OUTPUT_DIR [PILOT_TOURNAMENTS]');
const capacityLevels = [[2, 2], [5, 5], [10, 10], [20, 15]];
const pilotLevel = capacityLevels.find(([tournaments]) => tournaments === Number(pilotTournamentCount));
if (mode === 'pilot') assert.ok(pilotLevel, 'Choose a hosted capacity ramp level for the pilot');
const output = resolve(directory);
mkdirSync(output, { recursive: true, mode: 0o700 });
const runId = randomUUID();
const startedAt = Date.now();
const monotonicStart = performance.now();
const activeSockets = new Set();
const issuedSockets = new Set();
const websocketAgent = new Agent({ proxyEnv: process.env });
const recovery = mode === 'recover' ? JSON.parse(readFileSync(required('FOLDED_INTERRUPTED_WAVE_FILE'), 'utf8')) : null;
let waveNumber = 0;
let monitoringFailure;
const report = { runId, mode, status: 'started', revisions, startedAt: new Date(startedAt).toISOString(), waves: [] };

function record(event, details = {}) {
  appendFileSync(join(output, 'hosted-events.jsonl'), JSON.stringify({ at: new Date().toISOString(), runId, event, ...details }) + '\n', { mode: 0o600 });
}
function snapshot() {
  const path = join(output, 'hosted-result.json');
  writeFileSync(`${path}.${runId}`, JSON.stringify(report, null, 2), { mode: 0o600 });
  renameSync(`${path}.${runId}`, path);
}
function required(name) {
  const value = process.env[name];
  assert.ok(value, `Missing ${name}`);
  return value;
}

async function json(url, options = {}, acceptable = [200]) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(25_000), ...options });
  if (!acceptable.includes(response.status)) {
    const error = await response.json().catch(() => null);
    const detail = typeof error?.error === 'string' ? ` (${error.error.slice(0, 160)})` : '';
    throw new Error(`${options.method ?? 'GET'} ${new URL(url).pathname} HTTP ${response.status}${detail}`);
  }
  return { status: response.status, state: await response.json(), timing: response.headers.get('server-timing') };
}

function readPlan() {
  const { project, approvalReference, maxTournaments, maxTables, maxSockets, maxRequestsInFlight, soak } = JSON.parse(readFileSync(required('FOLDED_LOAD_APPROVAL_FILE'), 'utf8'));
  assert.equal(project, PROJECT);
  assert.ok(typeof approvalReference === 'string' && approvalReference.trim().length >= 5 && approvalReference.length <= 120, 'A recorded staging load authorization is required');
  for (const [value, ceiling] of [[maxTournaments, 20], [maxTables, 15], [maxSockets, 1120], [maxRequestsInFlight, 120]]) {
    assert.ok(Number.isInteger(value) && value >= 1 && value <= ceiling, 'Invalid approved staging ceiling');
  }
  if (mode === 'soak') {
    assert.equal(soak?.seconds, 86_400, 'A continuous 24-hour staging soak must be approved');
    assert.ok(Number.isInteger(soak.tournaments) && soak.tournaments >= 2 && soak.tournaments <= maxTournaments);
    assert.ok(Number.isInteger(soak.tables) && soak.tables >= 1 && soak.tables <= maxTables);
    assert.ok(soak.tournaments * 50 + soak.tables * 8 <= maxSockets, 'Soak exceeds approved socket ceiling');
  }
  return { approvalReference, maxTournaments, maxTables, maxSockets, maxRequestsInFlight, soak };
}

async function candidates() {
  const markers = await Promise.all([FOLDED, NETWORK].map(async origin => (await json(`${origin}/.well-known/folded-clearance.json`, { cache: 'no-store' })).state));
  for (const marker of markers) for (const [key, expected] of Object.entries({ ...revisions, project: PROJECT })) assert.equal(marker[key], expected, `Hosted ${key} marker differs`);
  assert.ok(markers[0].run && markers[1].run, 'Both hosted deployment markers must include a CI run');
  assert.equal(markers[0].run, markers[1].run, 'Worker and Pages staging markers must come from the same run');
  const health = (await json(`${FOLDED}/api/health`)).state;
  assert.equal(health.ok, true);
  report.stagingRun = markers[0].run;
}

const sampleTime = 10_000;
const tournamentRoute = room => `/api/tournaments/${room.code}`;
const tableRoute = room => `/api/tables/${room.code}`;
const tokenQuery = token => `?token=${encodeURIComponent(token)}`;
const coins = cents => Number.isSafeInteger(cents) && cents >= 0;

function stats() {
  const map = new Map();
  return {
    add(name, time) { if (!map.has(name)) map.set(name, []); map.get(name).push(time); },
    result() {
      return Object.fromEntries([...map].map(([name, raw]) => {
        const sorted = raw.toSorted((a, b) => a - b);
        const quantile = pct => Math.round(sorted[Math.ceil(pct * sorted.length) - 1]);
        return [name, { n: sorted.length, p95Ms: quantile(.95), p99Ms: quantile(.99) }];
      }));
    },
  };
}

function limit(max) {
  let inFlight = 0;
  const queue = [];
  return async action => {
    if (inFlight >= max) await new Promise(resolve => queue.push(resolve));
    else inFlight++;
    try { return await action(); }
    finally { if (queue.length) queue.shift()(); else inFlight--; }
  };
}

async function ready() {
  const service = required('FOLDED_STAGING_SERVICE_ROLE_KEY');
  const operations = required('FOLDED_OPERATIONS_SECRET');
  const fromService = (path, body) => json(`${SUPABASE}/rest/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers: { apikey: service, authorization: `Bearer ${service}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(r => r.state);
  const ledger = () => fromService('rpc/network_folded_tournament_reconcile_v1', {});
  const operator = () => json(`${FOLDED}/api/access/admin/games/operations`, { headers: { authorization: `Bearer ${operations}` } }).then(r => r.state);
  const baseline = await ledger();
  assertLedger(baseline, !recovery);
  const status = await operator();
  assertLedger(status.ledger, !recovery);
  record('staging-preflight', { ciRun: report.stagingRun, ledger: baseline });
  return { fromService, ledger, operator };
}
function assertLedger(ledger, closed = false) {
  assert.ok(ledger, 'Staging reconciliation snapshot missing');
  for (const key of ['unreconciled_events', 'invalid_entries', 'negative_wallets', 'overdue_lobbies']) assert.equal(ledger[key], 0, `Staging ledger ${key}`);
  assert.equal(ledger.expected_escrow, ledger.ledger_escrow, 'Expected and linked escrow differ');
  if (closed) {
    assert.equal(ledger.open + ledger.started, 0, 'Outstanding staging tournament entries');
    assert.equal(ledger.ledger_escrow, 0, 'Outstanding staging tournament escrow');
  }
}
async function balances(accounts, services, schedule) {
  const groups = Array.from({ length: Math.ceil(accounts.length / 32) }, (_, i) => accounts.slice(i * 32, i * 32 + 32));
  const rows = (await Promise.all(groups.map(group => schedule(() => services.fromService(
    `game_wallets?select=user_id,balance&game_key=is.null&currency_code=eq.COIN&user_id=in.(${group.map(a => a.id).join(',')})`))))).flat();
  assert.equal(rows.length, accounts.length, 'Every fixture must have one authoritative staging wallet');
  const data = new Map(rows.map(row => [row.user_id, row.balance]));
  for (const { id } of accounts) assert.ok(coins(data.get(id)), 'Fixture wallet must have a valid nonnegative balance');
  return data;
}
function fixtures(requiredSeats) {
  const data = JSON.parse(readFileSync(required('FOLDED_STAGING_FIXTURES_FILE'), 'utf8'));
  assert.deepEqual(data.scope, { project: PROJECT, game: FOLDED, network: NETWORK });
  assert.ok(Array.isArray(data.accounts) && data.accounts.length >= requiredSeats, `Need ${requiredSeats} isolated OAuth sessions`);
  const accounts = data.accounts.slice(0, requiredSeats);
  assert.equal(new Set(accounts.map(account => account.id)).size, accounts.length, 'Fixture IDs must be unique');
  assert.equal(new Set(accounts.map(account => account.cookie)).size, accounts.length, 'Fixture sessions must be unique');
  assert.ok(accounts.every(({ id, cookie }) => identifier.test(id) && /^ftp_account=[^;\s]+$/.test(cookie)), 'Invalid fixture authentication manifest');
  return accounts;
}

async function wave(plan, shape, services) {
  waveNumber++;
  const clock = performance.now(), timing = stats(), schedule = limit(plan.maxRequestsInFlight);
  const needed = shape.tournaments * 50 + shape.tables * 8;
  assert.ok(needed <= plan.maxSockets, 'Requested workload exceeds the authorized connection count');
  const accounts = fixtures(needed);
  if (recovery?.roster) assert.deepEqual(accounts.map(({ id }) => id), recovery.roster, 'Recovery fixture order differs from the registered wave');
  const previous = recovery ? new Map(recovery.previous) : await balances(accounts, services, schedule);
  assert.equal(previous.size, needed, 'The interrupted wave needs an opening balance for every fixture');
  assert.ok(accounts.every(account => coins(previous.get(account.id))), 'The interrupted wave has unknown opening balances');
  const expected = new Map(previous);
  const outcome = { wave: waveNumber, ...shape, accounts: needed, funded: 0, paid: 0, actions: 0, hands: 0, simultaneousSockets: 0, socketCloses: 0, socketSetupFailures: 0, socketMessages: 0 };
  const require = createRequire(join(resolve(required('FOLDED_CANDIDATE_PATH')), 'package.json'));
  const WS = require('ws');
  const request = (account, path, data, accepted) => schedule(async () => {
    const time = performance.now();
    const response = await json(`${FOLDED}${path}`, { method: data ? 'POST' : 'GET', headers: { cookie: account.cookie, origin: FOLDED, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }, accepted);
    const endpointName = path.split('?')[0].replace(/\/[A-Z0-9]{6}(?=\/|$)/g, '/:game');
    const category = account.mode ? `${account.mode} ${endpointName}` : endpointName;
    timing.add(category, performance.now() - time);
    for (const item of response.timing?.split(',') ?? []) {
      const match = item.trim().match(/^(mtt-queue|mtt-write);dur=([\d.]+)/);
      if (match) timing.add(`${account.mode ?? ''} ${match[1]}`.trim(), Number(match[2]));
    }
    return response.state;
  });
  async function createRoom(mode, roster) {
    const [host, ...guests] = roster.map(account => ({ ...account, mode }));
    const isTable = mode === 'casual';
    const buyIn = isTable ? 50 : mode === 'coin' ? 500 : 0;
    const requestId = randomUUID();
    const created = isTable ? await request(host, '/api/tables', { coinTier: 'd', coinQuote: buyIn, requestId }, [200, 201])
      : await request(host, '/api/tournaments', { mode, requestId, startingChips: 500, buyIn: 500, shares: [5000, 3000, 2000], blindMinutes: 1 }, [200, 201]);
    assert.match(created.code, /^[A-Z0-9]{6}$/);
    assert.ok(created.token, 'Host seat is missing');
    const room = { code: created.code, mode, buyIn, isTable, host: { ...host, token: created.token }, progress: new Map() };
    room.path = isTable ? tableRoute(room) : tournamentRoute(room);
    const others = await Promise.all(guests.map(async player => {
      const joined = await request(player, room.path + '/join', isTable ? { coinQuote: buyIn } : { quote: 500, requestId: randomUUID() }, [200, 201]);
      assert.ok(joined.token, 'Guest seat is missing');
      return { ...player, token: joined.token };
    }));
    room.seats = [room.host, ...others];
    await Promise.all(room.seats.map(async player => {
      const route = isTable ? room.path : room.path + '/session';
      const state = await request(player, route + tokenQuery(player.token));
      const id = isTable ? state.viewer?.id : state.session?.playerId;
      assert.ok(id, 'Fixture seat has no game player ID');
      player.playerId = id;
      assert.ok(expected.get(player.id) >= buyIn, 'Fixture balance is insufficient for this wave');
      expected.set(player.id, expected.get(player.id) - buyIn);
    }));
    assert.equal(new Set(room.seats.map(a => a.playerId)).size, roster.length);
    outcome.funded += buyIn * roster.length;
    return room;
  }
  async function recoverRoom(mode, roster, saved) {
    assert.equal(saved.mode, mode);
    assert.match(saved.code, /^[A-Z0-9]{6}$/);
    const isTable = mode === 'casual';
    const buyIn = isTable ? 50 : mode === 'coin' ? 500 : 0;
    const room = { code: saved.code, mode, buyIn, isTable, progress: new Map() };
    room.path = isTable ? tableRoute(room) : tournamentRoute(room);
    room.seats = await Promise.all(roster.map(async account => {
      const player = { ...account, mode };
      const recovered = await request(player, room.path + '/recover', {});
      assert.ok(recovered.token, 'Interrupted staging seat could not be recovered');
      player.token = recovered.token;
      if (isTable) player.playerId = recovered.playerId;
      else {
        const state = await request(player, room.path + '/session' + tokenQuery(player.token));
        player.playerId = state.session?.playerId;
      }
      assert.ok(player.playerId, 'Recovered staging seat has no player ID');
      assert.ok(expected.get(player.id) >= buyIn, 'Recovered seat has an invalid opening balance');
      expected.set(player.id, expected.get(player.id) - buyIn);
      return player;
    }));
    assert.equal(new Set(room.seats.map(player => player.playerId)).size, roster.length);
    room.host = room.seats[0];
    outcome.funded += buyIn * roster.length;
    return room;
  }
  function connectAttempt(room, player) {
    const socketPath = room.isTable ? '/ws' : '/table/ws';
    const born = performance.now();
    const url = `wss://${new URL(FOLDED).host}${room.path}${socketPath}${tokenQuery(player.token)}`;
    return new Promise((resolveConnection, reject) => {
      const socket = new WS(url, {
        headers: { cookie: player.cookie, origin: FOLDED }, agent: websocketAgent,
        handshakeTimeout: 25_000, followRedirects: false,
      });
      issuedSockets.add(socket);
      let completed = false;
      const timeout = setTimeout(() => fail(new Error('Socket did not deliver its first state'), 'ETIMEDOUT'), 25_000);
      function fail(error, code, cloudflareRay) {
        if (completed) return;
        completed = true;
        clearTimeout(timeout);
        const message = String(error.message).replace(/wss?:\/\/\S+/g, '[staging WebSocket]').slice(0, 160);
        socket.terminate();
        reject(Object.assign(new Error(message), { code, cloudflareRay }));
      }
      socket.on('open', () => {
        activeSockets.add(socket);
        outcome.simultaneousSockets = Math.max(outcome.simultaneousSockets, activeSockets.size);
      });
      socket.on('close', () => {
        activeSockets.delete(socket);
        issuedSockets.delete(socket);
        outcome.socketCloses++;
        fail(new Error('Socket closed before its first state'), 'ECONNRESET');
      });
      socket.on('error', error => fail(error, error.code));
      socket.on('unexpected-response', (_request, response) => {
        response.resume();
        const ray = String(response.headers['cf-ray'] ?? '');
        fail(new Error(`Socket server returned HTTP ${response.statusCode}`), response.statusCode,
          /^[a-f\d]{16}-[A-Z]{3}$/.test(ray) ? ray : undefined);
      });
      socket.on('message', frame => {
        outcome.socketMessages++;
        if (completed) return;
        const text = frame.toString();
        if (!text.startsWith('{')) return;
        let state;
        try { state = JSON.parse(text); } catch { return; }
        const view = state.state ?? state;
        if (!Array.isArray(view.players)) return;
        completed = true;
        clearTimeout(timeout);
        timing.add('first websocket snapshot', performance.now() - born);
        resolveConnection();
      });
    });
  }
  async function connect(room, player) {
    const transient = new Set(['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT', 502, 503, 504, 520, 522, 524]);
    for (let attempt = 1; ; attempt++) {
      try {
        return await connectAttempt(room, player);
      } catch (error) {
        outcome.socketSetupFailures++;
        record('socket-setup-failed', {
          wave: waveNumber, room: room.code, mode: room.mode, attempt, activeSockets: activeSockets.size,
          error: error.message, code: error.code, cloudflareRay: error.cloudflareRay,
        });
        if (attempt === 3 || !transient.has(error.code)) throw error;
        await sleep(1000 * attempt);
      }
    }
  }
  function award(room, ordered, payouts) {
    assert.deepEqual(ordered.map(r => r.place), room.seats.map((_, i) => i + 1));
    for (const [i, placement] of ordered.entries()) {
      const player = room.seats.find(member => member.playerId === placement.id);
      assert.ok(player, 'Standing has a player outside its fixture roster');
      expected.set(player.id, expected.get(player.id) + (payouts[i] ?? 0));
      outcome.paid += payouts[i] ?? 0;
    }
  }
  async function takeTurn(room, view, reader, endpoint, suffix) {
    const turn = view.players?.find(p => p.turn);
    if (!turn || !view.started || view.paused || ['showdown', 'finished'].includes(view.street)) return;
    const actor = room.seats.find(player => player.playerId === (room.isTable ? turn.id : turn.id.replace(/^mtt-/, '')));
    if (!actor) return;
    const current = reader === actor ? view : await request(actor, room.path + suffix + tokenQuery(actor.token), undefined, [200, 409]);
    if (current.code !== view.code || !current.started || current.paused || ['showdown', 'finished'].includes(current.street)) return;
    if (!current.players?.some(player => player.id === turn.id && player.turn && !player.folded && !player.eliminated && player.chips > 0)) return;
    const response = await request(actor, room.path + endpoint, {
      token: actor.token, turnSerial: current.turnSerial, turnTable: current.code,
      type: current.canAllIn ? 'allin' : current.toCall ? 'call' : 'check',
    }, [200, 409]);
    if (!response.error) outcome.actions++;
  }
  function countHands(room, view) {
    const last = room.progress.get(view.code) ?? 0;
    if (Number.isSafeInteger(view.handNumber) && view.handNumber > last) {
      room.progress.set(view.code, view.handNumber);
      outcome.hands += view.handNumber - last;
    }
  }
  async function play(room) {
    const view = await request(room.host, room.path + (room.isTable ? tokenQuery(room.host.token) : ''));
    if (room.isTable) {
      countHands(room, view);
      if (view.street === 'finished' && view.coinTable?.finalized === 'settled') {
        award(room, view.placements.map(p => ({ id: p.playerId, place: p.place })).sort((a,b)=>a.place-b.place), [250, 100, 50]);
        return true;
      }
      await takeTurn(room, view, room.host, '/action', '');
      return false;
    }
    if (view.status === 'finished' && (room.mode !== 'coin' || view.finance?.status === 'settled')) {
      assert.equal(view.players.reduce((sum, p) => sum + p.chips, 0), 25_000);
      const payouts = room.mode === 'coin' ? [12_500, 7_500, 5_000] : [];
      if (room.mode === 'coin') assert.deepEqual(view.finance.awards.slice(0, 3).map(a => a.amount), payouts);
      award(room, view.players.map(p => ({ id: p.id, place: p.finishPlace })).sort((a,b)=>a.place-b.place), payouts);
      return true;
    }
    const scannedTables = new Set();
    await Promise.all(view.tables.filter(table => table.status !== 'closed').map(async table => {
      const player = view.players.find(p => p.tableNumber === table.tableNumber && !p.eliminated && p.chips > 0);
      if (!player) return;
      const reader = room.seats.find(a => a.playerId === player.id);
      assert.ok(reader, 'Staging table assigned an unexpected seat');
      const state = await request(reader, room.path + '/table' + tokenQuery(reader.token), undefined, [200, 409]);
      if (!state.code || scannedTables.has(state.code)) return;
      scannedTables.add(state.code);
      countHands(room, state);
      await takeTurn(room, state, reader, '/table/action', '/table');
    }));
    return false;
  }

  try {
    // Authentication is verified before creating rooms or moving currency.
    await Promise.all(accounts.map(async account => {
      const me = await request(account, '/api/auth/me');
      assert.equal(me.identity?.providerId, account.id, 'Hosted OAuth session belongs to the wrong fixture');
    }));
    const gameSpecs = [
      ...Array.from({ length: shape.tables }, (_, i) => ['casual', accounts.slice(i * 8, (i + 1) * 8)]),
      ...Array.from({ length: shape.tournaments }, (_, i) => [i % 2 ? 'free' : 'coin', accounts.slice(shape.tables * 8 + i * 50, shape.tables * 8 + (i + 1) * 50)]),
    ];
    const gameRooms = await Promise.all(gameSpecs.map(([kind, roster], index) => recovery
      ? recoverRoom(kind, roster, recovery.rooms[index]) : createRoom(kind, roster)));
    const rooms = gameRooms.map(({ code, mode }) => ({ code, mode }));
    if (recovery) {
      record('rooms-recovered', { wave: waveNumber, rooms });
    } else {
      record('rooms-registered', { wave: waveNumber, rooms });
      const checkpoint = { revisions, shape, rooms, roster: accounts.map(({ id }) => id), previous: [...previous] };
      writeFileSync(join(output, 'active-wave.json'), JSON.stringify(checkpoint), { mode: 0o600 });
      await Promise.all(gameRooms.map(room => request(room.host, room.path + (room.isTable ? '/action' : '/start'), { token: room.host.token, ...(room.isTable ? { type: 'start' } : {}) })));
      for (let i = 0; i < gameRooms.length; i += 2) {
        let upgradeFailure;
        await Promise.all(gameRooms.slice(i, i + 2).flatMap(room => room.seats.map(player => schedule(async () => {
          if (upgradeFailure) return;
          try {
            await connect(room, player);
          } catch (error) {
            upgradeFailure ??= error;
          }
        }))));
        if (upgradeFailure) throw upgradeFailure;
      }
      assert.equal(activeSockets.size, needed, 'Failed to hold the target concurrent socket count');
      record('sockets-open', { wave: waveNumber, sockets: activeSockets.size });
    }
    const remaining = new Set(gameRooms);
    while (remaining.size) {
      if (monitoringFailure) throw monitoringFailure;
      assert.ok(performance.now() - clock < 20 * 60_000, 'Hosted game wave timed out; inspect the retained staging rooms');
      await Promise.all([...remaining].map(async room => { if (await play(room)) remaining.delete(room); }));
      if (remaining.size) await sleep(250);
    }
    if (!recovery) assert.ok(outcome.actions > 0 && outcome.hands > 0, 'The hosted wave did not exercise active play');
    const after = await balances(accounts, services, schedule);
    for (const [id, actual] of after) assert.equal(actual, expected.get(id), 'Staging player wallet differs from modeled result');
    assert.equal(outcome.paid, outcome.funded, 'Hosted wave did not exhaust its staging CØIN commitments');
    assertLedger(await services.ledger(), true);
    const result = { ...outcome, elapsedSeconds: Math.round((performance.now() - clock) / 1000), latency: timing.result() };
    record('wave-reconciled', result);
    report.waves.push(result);
    snapshot();
  } finally {
    for (const socket of issuedSockets) socket.terminate();
    issuedSockets.clear();
    activeSockets.clear();
  }
}

snapshot();
let monitor;
try {
  await candidates();
  const services = await ready();
  if (mode !== 'preflight') {
    const plan = readPlan();
    report.approval = plan.approvalReference;
    let lastSample = Date.now();
    let monitoring = false;
    monitor = setInterval(async () => {
      if (monitoring || monitoringFailure) return;
      monitoring = true;
      const now = Date.now();
      try {
        assert.ok(now - lastSample <= 45_000, 'Gap in continuous staging monitoring');
        assertLedger(await services.ledger());
        const ops = await services.operator();
        assertLedger(ops.ledger);
        const anomalous = ops.games?.filter(game => game.unavailable || game.recovery === 'review' || (game.finance && !game.finance.nextAt));
        assert.ok(!anomalous?.length, 'Staging operator monitor requires review');
        record('monitor', { ledger: ops.ledger, wave: waveNumber, sockets: activeSockets.size, rssBytes: process.memoryUsage().rss });
        lastSample = now;
      } catch (error) {
        monitoringFailure = error;
        record('monitor-failed', { reason: error.message });
      } finally { monitoring = false; }
    }, sampleTime);
    if (mode === 'recover') {
      assert.deepEqual(recovery.revisions, revisions);
      const { tournaments, tables } = recovery.shape;
      assert.ok(capacityLevels.some(([mtt, casual]) => tournaments === mtt && tables === casual));
      assert.equal(recovery.rooms.length, tournaments + tables);
      await wave(plan, recovery.shape, services);
    } else if (mode === 'capacity' || mode === 'pilot') {
      const levels = mode === 'pilot' ? [pilotLevel] : capacityLevels;
      for (const [tournaments, tables] of levels) {
        if (tournaments > plan.maxTournaments || tables > plan.maxTables || tournaments * 50 + tables * 8 > plan.maxSockets) break;
        await wave(plan, { tournaments, tables }, services);
        const observed = report.waves.at(-1).latency['coin /api/tournaments/:game/join'];
        assert.ok(observed, 'The hosted ramp did not record funded admission latency');
        const targetMs = tournaments === 2 ? 2000 : 5000;
        if (observed.p95Ms >= targetMs) {
          const details = { tournaments, tables, targetMs, observedMs: observed.p95Ms };
          (report.missedLatencyTargets ??= []).push(details);
          record('registration-latency-target-missed', details);
          snapshot();
        }
      }
      const targetSockets = mode === 'pilot' ? pilotLevel[0] * 50 + pilotLevel[1] * 8 : 1120;
      assert.equal(report.waves.at(-1)?.simultaneousSockets, targetSockets, 'The hosted run did not reach its target connection count');
    } else {
      const begin = performance.now();
      do { await wave(plan, plan.soak, services); }
      while (performance.now() - begin < 86_400_000);
      report.activeSeconds = Math.floor((performance.now() - begin) / 1000);
    }
  }
  if (monitoringFailure) throw monitoringFailure;
  assertLedger(await services.ledger(), true);
  report.status = 'passed';
  record('completed', { mode });
} catch (error) {
  report.status = 'failed';
  report.error = error.message;
  record('failed', { reason: error.message });
  console.error(error.message);
  process.exitCode = 1;
} finally {
  clearInterval(monitor);
  report.completedAt = new Date().toISOString();
  report.monotonicSeconds = Math.round((performance.now() - monotonicStart) / 1000);
  snapshot();
}
