import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const dbUrl = process.env.COIN_TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(dbUrl).hostname)) {
  throw new Error('The concurrency suite requires an isolated local PostgreSQL database.');
}
const literal = value => "'" + String(value).replaceAll("'", "''") + "'";
const json = value => literal(JSON.stringify(value)) + '::jsonb';
const players = Array.from({ length: 4 }, () => randomUUID());
const identity = id => 'network:' + id;
const match = randomUUID();
const refundMatch = randomUUID();
const expiryMatch = randomUUID();
const product = randomUUID();
const installTag = 'coin-test-' + match;

function sql(query) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.COIN_TEST_PSQL ?? 'psql', [dbUrl, '-XAtq', '-v', 'ON_ERROR_STOP=1']);
    let output = '';
    let errors = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { errors += chunk; });
    child.once('error', reject);
    child.once('close', status => status === 0 ? resolve(output.trim()) : reject(new Error(errors.trim())));
    child.stdin.end(query);
  });
}

function command(action, fields = {}, commandMatch = match) {
  return { match: commandMatch, request: randomUUID(), action, ...fields };
}

async function send(payload) {
  return JSON.parse(await sql(`set role service_role; select public.network_folded_command_v1(${json(payload)});`));
}

function asPlayer(player, query) {
  return sql(`set role authenticated; set request.jwt.claims=${literal(JSON.stringify({
    sub: player, aud: 'authenticated', role: 'authenticated',
  }))}; ${query}`);
}

const oldControls = (await sql(`select enabled from network_economy.settings;
  select enabled from network_economy.sources where destination='poker';`)).split('\n');

try {
  await sql(`begin;
    update network_economy.settings set enabled=true;
    update network_economy.sources set enabled=true where destination='poker';
    insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values
      ${players.map((id, index) => `(${literal(id)},'{"provider":"discord"}',${json({ username: 'coin_' + match.slice(0, 8) + index })})`).join(',')};
    select network_economy.coin(id,6000,'test',id,'Concurrency opening balance')
      from public.profiles where id in (${players.map(literal)});
    insert into public.shop_products(id,sku,name,currency_code,price,item_type,item_key)
      values(${literal(product)},${literal(installTag.toUpperCase())},'Concurrency cosmetic','COIN',1,'cosmetic',${literal(installTag)});
    insert into network_economy.items(product_id,rarity,category,acquisition,published)
      values(${literal(product)},'rare','avatar','market',true);
    commit;`);
  await sql(`select network_economy.save_coin_version(null,
    jsonb_build_object('version',(network_economy.coin_config()).version,'folded_enabled',true),${literal(installTag)});`);

  const open = await send(command('open', { tier: 'd' }));
  assert.equal(open.buy_in, 50);
  const seat = command('reserve', { player: identity(players[0]), quote: open.buy_in });
  const reservations = await Promise.all(Array.from({ length: 8 }, () => send(seat)));
  assert.ok(reservations.every(row => row.funded === 1 && row.pot === 50));
  await Promise.all(players.slice(1).map(player => send(command('reserve', { player: identity(player), quote: open.buy_in }))));
  const placements = players.map(identity);
  await send(command('start', { players: placements }));
  const settlement = command('settle', { placements });
  const racingSettlements = await Promise.all(Array.from({ length: 8 }, () => send(settlement)));
  assert.ok(racingSettlements.every(row => row.status === 'settled' && row.pot === 200));
  assert.deepEqual(racingSettlements[0].placements.map(row => row.coin), [125, 50, 25, 0]);
  assert.equal(await sql(`select count(*)||':'||sum(delta) from public.wallet_ledger where reference_id=${literal(open.id)}`), '7:0');
  await assert.rejects(send(command('cancel')), /already settled/);

  const refundable = await send(command('open', { tier: 'a' }, refundMatch));
  await send(command('reserve', { player: identity(players[0]), quote: refundable.buy_in }, refundMatch));
  await assert.rejects(send(command('start', { players: [identity(players[0])] }, refundMatch)), /cannot start/);
  const cancel = command('cancel', {}, refundMatch);
  await Promise.all(Array.from({ length: 8 }, () => send(cancel)));
  assert.equal(await sql(`select count(*)||':'||sum(delta) from public.wallet_ledger where reference_id=${literal(refundable.id)}`), '2:0');

  const expired = await send(command('open', { tier: 'd' }, expiryMatch));
  await send(command('reserve', { player: identity(players[0]), quote: expired.buy_in }, expiryMatch));
  const expire = player => asPlayer(player, `select public.network_folded_expire_v1(${literal(expired.id)});`);
  await assert.rejects(expire(players[1]), /table unavailable/);
  await assert.rejects(expire(players[0]), /has not expired/);
  await sql(`update network_economy.folded_tables set deadline=now()-interval '1 minute' where id=${literal(expired.id)};`);
  const snapshot = JSON.parse(await asPlayer(players[0], 'select public.network_member_economy_v1();'));
  assert.ok(snapshot.folded_holds.some(hold => hold.id === expired.id && hold.expired));
  const expiry = await Promise.all(Array.from({ length: 8 }, () => expire(players[0])));
  assert.ok(expiry.every(row => JSON.parse(row).status === 'cancelled'));
  assert.equal(await sql(`select count(*)||':'||sum(delta) from public.wallet_ledger where reference_id=${literal(expired.id)}`), '2:0');

  const purchase = request => asPlayer(players[0], `select public.network_purchase_v1(${literal(product)},${literal(request)},5000);`);
  const purchaseId = randomUUID();
  const purchases = await Promise.all(Array.from({ length: 8 }, () => purchase(purchaseId)));
  assert.ok(purchases.every(item => item === purchases[0]));
  await assert.rejects(purchase(randomUUID()), /already owned/);
  assert.equal(await sql(`select quantity from public.player_inventory where product_id=${literal(product)}`), '1');

  const missionRequests = await Promise.all(Array.from({ length: 8 }, () =>
    asPlayer(players[0], 'select public.network_member_economy_v1();')));
  assert.ok(missionRequests.every(row => JSON.parse(row).missions.filter(item => item.queue_slot).length === 3));
  assert.equal(await sql(`select count(*) from public.game_wallets where user_id=${literal(players[0])} and currency_code='COIN'`), '1');

  await sql(`insert into network_economy.degen_loadouts(user_id,slot,name,items,active)
    select ${literal(players[0])},1,'Concurrent claim',jsonb_object_agg(definition->>'slot',id),true
    from network_economy.degen_parts where definition->>'kind'='primary' and definition->>'collection'='no-change';`);
  const offer = JSON.parse(await asPlayer(players[0], 'select public.deoen_offers_v1();'));
  const resident = JSON.parse(await asPlayer(players[0],
    `select public.deoen_start_v1(${literal(offer.offer_id)},${literal(offer.choices[0].id)});`));
  const trip = resident.trip.id;
  await sql(`update deoen_life.adventures set started_at=now()-interval '1 hour',ready_at=now()-interval '1 minute'
    where id=${literal(trip)};`);
  const claims = await Promise.all(Array.from({ length: 8 }, () =>
    asPlayer(players[0], `select public.deoen_claim_v1(${literal(trip)});`)));
  assert.ok(claims.every(report => report === claims[0]));
  const earned = JSON.parse(claims[0]);
  assert.ok(earned.coin >= 20 && earned.coin <= 30 && earned.xp > 0);
  assert.equal(await sql(`select count(*) from deoen_life.xp_events where reference=${literal(trip)}`), '1');
  assert.equal(await sql(`select count(*) from public.wallet_ledger where reference_id=${literal(trip)}`), '1');
  console.log('Verified concurrent mission initialization, CØIN reservations, settlement, cancellation, cosmetic purchases and adventure claims.');
} finally {
  await sql(`begin;
    delete from network_economy.folded_flags where table_id in (select id from network_economy.folded_tables where match_id in (${[match, refundMatch, expiryMatch].map(literal)}));
    delete from network_economy.folded_commands where table_id in (select id from network_economy.folded_tables where match_id in (${[match, refundMatch, expiryMatch].map(literal)}));
    delete from network_economy.folded_seats where table_id in (select id from network_economy.folded_tables where match_id in (${[match, refundMatch, expiryMatch].map(literal)}));
    delete from network_economy.folded_tables where match_id in (${[match, refundMatch, expiryMatch].map(literal)});
    delete from public.player_inventory where product_id=${literal(product)};
    delete from public.shop_purchases where product_id=${literal(product)};
    delete from network_economy.items where product_id=${literal(product)};
    delete from public.shop_products where id=${literal(product)};
    delete from public.wallet_ledger where wallet_id in (select id from public.game_wallets where user_id in (${players.map(literal)}));
    delete from auth.users where id in (${players.map(literal)});
    delete from network_economy.coin_versions where reason=${literal(installTag)};
    update network_economy.settings set enabled=${oldControls[0] === 't'};
    update network_economy.sources set enabled=${oldControls[1] === 't'} where destination='poker';
    commit;`);
}
