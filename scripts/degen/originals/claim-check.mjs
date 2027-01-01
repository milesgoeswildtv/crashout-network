import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const [packagePath, reportPath] = process.argv.slice(2);
assert(packagePath && reportPath, 'Usage: claim-check.mjs EMBEDDED_POSTGRES_MODULE REPORT');
const { default: EmbeddedPostgres } = await import(pathToFileURL(resolve(packagePath)));
const log = [];
const server = new EmbeddedPostgres({
  databaseDir: await mkdtemp(join(dirname(resolve(reportPath)), 'starter-postgres-')),
  port: 15543, user: 'originals_fixture', password: randomUUID(), persistent: false,
  autoRehydrateSymlinks: true, postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
  onLog: text => log.push(String(text)), onError: error => log.push(String(error)),
});
const sessions = [];
const players = { existing: randomUUID(), fresh: randomUUID() };

const migration = name => readFile('supabase/migrations/' + name + '.sql', 'utf8');
const extract = (sql, name) => {
  const start = sql.indexOf('function ' + name + '(');
  assert(start >= 0, 'Missing production function ' + name);
  return sql.slice(sql.lastIndexOf('create ', start), sql.indexOf('$$;', start) + 3);
};
const rows = async (db, sql, args) => (await db.query(sql, args)).rows;
const state = async db => (await rows(db, 'select public.network_degen_loadouts_v1() as value'))[0].value;
const claim = async (db, set) => (await rows(db, 'select public.network_degen_choose_original_v2($1) as value', [set]))[0].value;

async function connect(role, user, label) {
  const db = server.getPgClient();
  sessions.push(db);
  await db.connect();
  if (role) await db.query(role === 'anon' ? 'set role anon' : 'set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('application_name',$2,false)",
    [user ?? '', label]);
  return db;
}

async function createFixture(db) {
  await db.query(`
    create role anon; create role authenticated;
    create schema auth; create schema network_economy;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function public.data_api_token_audience_allowed() returns boolean language sql stable as $$ select true $$;
    create table public.profiles (id uuid primary key, player_id text unique);
    create table public.user_blocks (blocker uuid, blocked uuid);
    create table public.shop_products (id uuid primary key, game_key text,currency_code text default 'COIN',
      item_type text default 'cosmetic', item_key text, item_metadata jsonb default '{}', active boolean default false);
    create table public.player_inventory (user_id uuid, game_key text, product_id uuid, item_key text, item_type text,
      quantity integer, item_metadata jsonb, primary key (user_id,product_id));
    create table public.game_wallets (user_id uuid, game_key text,currency_code text,balance bigint);
    create table public.shop_purchases (id uuid default gen_random_uuid(),user_id uuid,product_id uuid,price bigint);
    create table network_economy.items (product_id uuid primary key, acquisition text, acquisition_class text,
      category text default 'degen-primary', collection_id text, asset text, published boolean default false,placeholder boolean default false);
    create table network_economy.equipped (product_id uuid);
    create table network_economy.compatibility (product_id uuid, destination text);
    create table network_economy.settings (enabled boolean);
    create table network_economy.assignments (id uuid,user_id uuid,category text);
    insert into network_economy.settings values(true);
  `);
  const foundation = await migration('20261212174051_progression_foundation');
  for (const name of ['member', 'lock_member', 'require_enabled']) {
    await db.query(extract(foundation, 'network_economy.' + name));
  }
  await db.query(extract(await migration('20261230003326_unified_coin'), 'network_economy.grant_item'));
  await db.query(await migration('20261228015308_degen_workshop'));
  await db.query(await migration('20270101041036_degen_starter_originals'));
  for (const [key, id] of Object.entries(players)) {
    await db.query('insert into public.profiles values($1,$2)', [id, key]);
    await db.query("insert into public.game_wallets values($1,null,'COIN',811),($1,'fixture-game','TEST',52)", [id]);
  }
}

async function putPart(db, id, slot, collection, unlock, recipient) {
  const product = randomUUID();
  const model = '/assets/degen/v5/' + id + '.glb';
  await db.query('insert into public.shop_products (id,item_key) values ($1,$2)', [product, id]);
  await db.query('insert into network_economy.items (product_id,acquisition,collection_id,asset) values($1,$2,$3,$4)',
    [product, unlock === 'exchange' ? 'market' : 'earned', 'degen-' + collection, model]);
  await db.query('insert into network_economy.degen_parts values($1,$2,$3)', [id, product, {
    id, slot, collection, unlock, model, kind: 'primary', rig: 'degen-rigid-v1', profile: 'standard', assetVersion: 5, tier: 'Ø',
  }]);
  if (recipient) await db.query("select network_economy.grant_item($1,$2,'fixture-paid',null)", [recipient, product]);
  return product;
}

let running = false;
try {
  await server.initialise();
  await server.start();
  running = true;
  const admin = await connect(undefined, undefined, 'originals-admin');
  await createFixture(admin);
  const originalPlayer = await connect('authenticated', players.existing, 'originals-first-device');
  const secondDevice = await connect('authenticated', players.existing, 'originals-second-device');
  const newPlayer = await connect('authenticated', players.fresh, 'originals-fresh');
  const anonymous = await connect('anon', undefined, 'originals-anonymous');

  await assert.rejects(claim(anonymous, 'no-change'), /permission denied/i);
  await assert.rejects(originalPlayer.query('select * from network_economy.degen_starter_claims'), /permission denied/i);
  await assert.rejects(claim(originalPlayer, 'no-change'), /unavailable/i);
  assert.deepEqual((await state(originalPlayer)).starterOriginals.choices, []);

  const sets = await rows(admin, 'select id,parts from network_economy.degen_starter_sets order by id');
  assert.equal(sets.length, 5);
  for (const set of sets) for (const [slot, id] of Object.entries(set.parts)) {
    await putPart(admin, id, slot, set.id, 'starter-original');
  }

  const prior = {};
  for (const slot of ['head','arms','torso','legs','feet']) {
    const id = 'paid-fixture-' + slot;
    const product = await putPart(admin, id, slot, 'paid-fixture', 'exchange', players.existing);
    await admin.query('insert into public.shop_purchases (user_id,product_id,price) values($1,$2,1300)', [players.existing, product]);
    prior[slot] = id;
  }
  await putPart(admin, 'legacy-starter-head', 'head', 'legacy-starter', 'starter');
  await newPlayer.query('select public.network_degen_claim_starter_v1()');
  const preClaim = await rows(admin, 'select item_key from public.player_inventory where user_id=$1', [players.fresh]);
  assert.deepEqual(preClaim, [{ item_key: 'legacy-starter-head' }]);
  for (let slot = 1; slot <= 5; slot++) {
    await admin.query('insert into network_economy.degen_loadouts values($1,$2,$3,$4,$5,3)',
      [players.existing, slot, 'Previous loadout ' + slot, prior, slot === 3]);
  }
  const walletRows = await rows(admin, 'select * from public.game_wallets order by user_id,game_key nulls first');
  const receipts = await rows(admin, 'select * from public.shop_purchases order by id');
  const priorSaves = (await state(originalPlayer)).loadouts;

  await admin.query("update network_economy.degen_starter_sets set ready=true where id='no-change'");
  await assert.rejects(claim(originalPlayer, 'no-change'), /unavailable/i);
  await admin.query('update network_economy.degen_starter_sets set ready=true');
  assert.equal((await state(originalPlayer)).starterOriginals.choices.length, 5);
  await assert.rejects(claim(originalPlayer, 'unknown-set'), /unavailable/i);

  const blocked = sets.find(set => set.id === 'no-change').parts.head;
  await admin.query("update network_economy.items set acquisition_class='adventure' where product_id=(select product_id from network_economy.degen_parts where id=$1)", [blocked]);
  await assert.rejects(claim(originalPlayer, 'no-change'), /could not be granted/i);
  assert.equal((await state(originalPlayer)).starterOriginals.selected, null);
  assert.deepEqual((await state(originalPlayer)).loadouts, priorSaves);
  assert.equal((await rows(admin, 'select count(*)::int as n from public.player_inventory where user_id=$1', [players.existing]))[0].n, 5);
  await admin.query('update network_economy.items set acquisition_class=null');

  await originalPlayer.query('begin');
  const first = await claim(originalPlayer, 'pavement-possum');
  const competing = claim(secondDevice, 'mold-money');
  try {
    let waiting = false;
    for (let attempt = 0; attempt < 40 && !waiting; attempt++) {
      const activity = await rows(admin, "select wait_event from pg_stat_activity where application_name='originals-second-device'");
      waiting = activity.some(entry => entry.wait_event === 'advisory');
      if (!waiting) await sleep(25);
    }
    assert(waiting, 'The concurrent claim did not wait on the same account lock');
    await originalPlayer.query('commit');
  } catch (error) {
    await originalPlayer.query('rollback');
    await competing.catch(() => {});
    throw error;
  }
  assert.deepEqual(await competing, first);
  assert.equal(first.starterOriginals.selected, 'pavement-possum');
  assert.deepEqual(first.loadouts.filter(row => row.slot <= 5), priorSaves.map(row => ({ ...row, active: false })));
  assert.equal(first.loadouts.find(row => row.active).slot, 6);

  assert.deepEqual(await claim(secondDevice, 'pavement-possum'), first);
  await originalPlayer.query('select public.network_degen_save_v1(3,$1,$2,3)', ['Previous loadout 3', prior]);
  const changed = await state(secondDevice);
  assert.equal(changed.loadouts.find(row => row.active).slot, 3);
  assert.deepEqual(await claim(secondDevice, 'mold-money'), changed);
  await secondDevice.query('select public.network_degen_equip_original_v2()');
  assert.equal((await state(originalPlayer)).loadouts.find(row => row.active).slot, 6);
  assert.equal((await claim(newPlayer, 'mold-money')).starterOriginals.selected, 'mold-money');
  assert.equal((await state(originalPlayer)).starterOriginals.selected, 'pavement-possum');
  const portraits = await rows(newPlayer, 'select public.network_degen_portraits_v1($1) as value', [['existing', 'fresh']]);
  assert.deepEqual(portraits[0].value, { existing: 'starter-pavement-possum-head', fresh: 'starter-mold-money-head' });

  const inventory = await rows(admin, `
    select user_id, count(*)::int as total, count(*) filter (where item_metadata->>'network_source'='degen-starter'
      and item_metadata->>'network_reference' is not null)::int as originals, max(quantity) as quantity
    from public.player_inventory group by user_id order by user_id
  `);
  assert.deepEqual(inventory.find(row => row.user_id === players.existing), {
    user_id: players.existing, total: 10, originals: 5, quantity: 1,
  });
  assert.deepEqual(inventory.find(row => row.user_id === players.fresh), {
    user_id: players.fresh, total: 6, originals: 5, quantity: 1,
  });
  assert.deepEqual(await rows(admin, 'select * from public.game_wallets order by user_id,game_key nulls first'), walletRows);
  assert.deepEqual(await rows(admin, 'select * from public.shop_purchases order by id'), receipts);

  const report = {
    postgres: (await rows(admin, 'show server_version'))[0].server_version,
    migration: '20270101041036_degen_starter_originals.sql',
    test: 'Isolated PostgreSQL with the real claim, inventory grant, and loadout functions',
    checks: ['authenticated-only', 'incomplete catalog blocked', 'legacy claim grants old items only',
      'failed grant rolls back', 'two concurrent device requests acquire one set', 'same claim idempotent',
      'retry preserves later equip', 'refresh returns persisted choice', 'all five previous presets retained',
      'separate accounts each claim one set', 'shared portrait source follows the active starter',
      'zero wallet changes across contexts', 'purchase history preserved'],
    passed: true,
  };
  await writeFile(reportPath, JSON.stringify(report,null,2) + '\n');
  console.log(JSON.stringify(report));
} catch (error) {
  if (log.length) console.error(log.slice(-5).join('\n'));
  throw error;
} finally {
  await Promise.allSettled(sessions.map(db => db.end()));
  if (running) await server.stop();
}
