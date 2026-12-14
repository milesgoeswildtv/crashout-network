import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

const destination = 'killer-among-us';
const event = 'killer-among-us.match_completed';
const missions = "'bad-company','creature-of-habit','chronically-online','first-offense'";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function rpc(player, name, args) {
  const { data, error } = await player.rpc(name, args);
  if (error) throw new Error(`${name} failed (${error.code})`);
  return data;
}

async function setMatchVerification(query, enabled) {
  await query(`with settings as (update network_economy.settings set enabled=${enabled}),
    sources as (update network_economy.sources set enabled=${enabled} where destination='${destination}'),
    event as (update network_economy.event_types set verified=${enabled} where code='${event}'),
    missions as (update network_economy.missions set state='${enabled ? 'active' : 'draft'}' where code in (${missions}))
    insert into public.audit_log(action,target_type,target_id,metadata)
      values('economy.staging_verification','destination','${destination}',jsonb_build_object('enabled',${enabled}));`, false);
}

async function fetchEvents(query, matchId) {
  assert.match(matchId, uuid);
  return query(`select event_id,user_id,occurred_at,metadata from network_economy.events
    where destination='${destination}' and code='${event}' and match_id='${matchId}' order by user_id;`);
}

async function startMatch(gameRequest, seats) {
  const lobby = await gameRequest(seats[0].cookie, '/api/lobbies', {});
  assert.equal(lobby.rulesVersion, 3);
  assert.match(lobby.code, /^[A-HJ-NP-Z2-9]{6}$/);
  const path = `/api/lobbies/${lobby.code}`;
  const read = (seat) => gameRequest(seat.cookie, path);
  const action = (seat, state, payload) => gameRequest(seat.cookie, `${path}/action`, {
    epoch: state.epoch, seq: state.me.seq, ...payload,
  });
  for (const seat of seats.slice(1)) await gameRequest(seat.cookie, `${path}/join`, {});
  for (const seat of seats) await action(seat, await read(seat), { action: 'ready', ready: true });
  const started = await action(seats[0], await read(seats[0]), { action: 'start' });
  assert.equal(started.phase, 'playing');
  assert.equal(started.players.length, 6);
  assert(started.players.every((seat) => !seat.bot));
  assert.match(started.matchId, uuid);
  const views = await Promise.all(seats.map(read));
  assert(views.every((view) => view.status === 'pre' && !('revealedKiller' in view)));
  return { read, started };
}

export async function verifyHostedMatch({ query, createPlayer, createMember, gameRequest, openSession, replayEvent }) {
  const [configuration] = await query(`select (select enabled from network_economy.settings) as economy,
    (select count(*)::int from network_economy.sources where enabled) as sources,
    (select count(*)::int from network_economy.event_types where destination is not null and verified) as verified,
    (select count(*)::int from network_economy.missions where code in (${missions}) and state='draft') as draft;`);
  assert.deepEqual(configuration, { economy: false, sources: 0, verified: 0, draft: 4 },
    'The hosted match check requires the dedicated staging economy in its inactive baseline');

  const seats = [];
  try {
    await setMatchVerification(query, true);
    for (let index = 0; index < 6; index++) {
      const player = createPlayer();
      const userId = await createMember(player);
      const seat = { player, userId };
      seats.push(seat);
      seat.cookie = await openSession(player);
      const state = await rpc(player, 'network_member_economy_v1');
      assert.equal(state.balance, 0);
      assert.equal(state.unclaimed, 0);
    }
    const { read, started } = await startMatch(gameRequest, seats);
    assert.deepEqual(await fetchEvents(query, started.matchId), []);
    console.log('Six real staging OAuth seats are in a hosted LOCKDOWN V3 match. Waiting on the game’s normal clock.');

    let finished = started;
    while (finished.phase === 'playing' && Date.now() < started.clock.absoluteAt + 60_000) {
      await sleep(15_000);
      [finished] = await Promise.all(seats.map(read));
    }
    assert.equal(finished.phase, 'finished');
    assert(['lockout', 'resolved'].includes(finished.finishReason));
    assert(finished.finishedAt - started.clock.startedAt >= 90_000);

    const deliveryDeadline = Date.now() + 90_000;
    let delivered = await fetchEvents(query, started.matchId);
    while (delivered.length < seats.length && Date.now() < deliveryDeadline) {
      await sleep(5_000);
      delivered = await fetchEvents(query, started.matchId);
    }
    assert.deepEqual(delivered.map((row) => row.user_id).sort(), seats.map((seat) => seat.userId).sort());
    const [replayed] = delivered;
    assert.deepEqual(replayed.metadata, { mode: 'lockdown-v3' });
    const duplicate = await replayEvent({ version: 1, source: destination, id: replayed.event_id,
      type: event, match: started.matchId, player: replayed.user_id,
      occurred_at: new Date(replayed.occurred_at).toISOString(), metadata: replayed.metadata });
    assert.equal(duplicate.status, 200);
    assert.equal((await duplicate.json()).outcome, 'duplicate');
    assert.equal((await fetchEvents(query, started.matchId)).length, seats.length);

    for (const { player } of seats) {
      const state = await rpc(player, 'network_member_economy_v1');
      const mission = (name) => state.missions.find((item) => item.name === name && item.count === 1);
      assert.equal(mission('BAD COMPANY')?.status, 'in progress');
      assert.equal(mission('CHRONICALLY ONLINE')?.status, 'in progress');
      assert.equal(mission('CREATURE OF HABIT')?.status, 'completed');
      const achievement = mission('FIRST OFFENSE');
      assert.equal(achievement?.status, 'completed');
      const args = { p_id: achievement.id };
      const results = await Promise.all([rpc(player, 'network_claim_v1', args), rpc(player, 'network_claim_v1', args)]);
      assert(results.every((receipt) => receipt.coin === 100 && receipt.xp === 150));
      const claimed = await rpc(player, 'network_member_economy_v1');
      assert.equal(claimed.balance, 100);
      assert.equal(claimed.rep.xp, 150);
      assert.equal(claimed.history.filter((transaction) => transaction.reference_id === achievement.id).length, 1);
      assert(achievement.rewards.length > 0 && achievement.rewards.every((reward) => claimed.stash.some((item) => item.id === reward.id)));
    }
    console.log('All six hosted match events arrived, replay was deduplicated, and each concurrent claim credited 100 CØIN and 150 XP once.');
  } finally {
    try {
      await setMatchVerification(query, false);
    } finally {
      await Promise.allSettled(seats.flatMap(({ player, cookie }) => [player.auth.signOut(),
        ...(cookie ? [gameRequest(cookie, '/api/auth/logout', {})] : [])]));
    }
  }
}
