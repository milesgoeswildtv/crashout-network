import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const [pglite, reportPath] = process.argv.slice(2);
const { PGlite } = await import(pathToFileURL(resolve(pglite)));
const db = new PGlite();
const extract = (source, name) => {
  const start = source.indexOf('function ' + name + '(');
  assert(start >= 0, 'Missing production function ' + name);
  return source.slice(source.lastIndexOf('create ', start), source.indexOf('$$;', start) + 3);
};
const quotes = await readFile('supabase/migrations/20261230000900_deoen_set_completion_quotes.sql', 'utf8');
const purchases = await readFile('supabase/migrations/20261230003326_unified_coin.sql', 'utf8');
const migrationFns = [extract(quotes, 'network_economy.remaining_set_price'),
  extract(purchases, 'network_economy.exchange_price'), extract(purchases, 'public.network_purchase_v1')];
const actor = '10000000-0000-4000-8000-000000000000';
const bundle = '20000000-0000-4000-8000-000000000000';
const part = n => '20000000-0000-4000-8000-00000000000' + n;
const request = n => '30000000-0000-4000-8000-00000000000' + n;

try {
  await db.exec(`
    create schema network_economy;
    create table public.shop_products(id uuid primary key, game_key text, stock_remaining integer, item_metadata jsonb);
    create table public.shop_purchases(id uuid primary key default gen_random_uuid(), user_id uuid, game_key text,
      product_id uuid, currency_code text, quantity integer, unit_price bigint, total_price bigint, request_id uuid,
      unique(user_id,request_id));
    create table public.player_inventory(user_id uuid,product_id uuid, quantity integer,primary key(user_id,product_id));
    create table public.guest_armory_catalog(product_id uuid, slot text);
    create table network_economy.items(product_id uuid primary key, acquisition text default 'market',
      published boolean default true, placeholder boolean default false, available_from timestamptz, available_until timestamptz,
      prerequisite uuid, price_override integer);
    create table network_economy.bundle_members(bundle uuid, member uuid, primary key(bundle, member));
    create table network_economy.wallet(user_id uuid primary key, balance bigint check(balance >= 0));
    create function network_economy.member() returns uuid language sql as $$ select '${actor}'::uuid $$;
    create function network_economy.lock_member(uuid) returns void language sql as $$ select pg_advisory_xact_lock(1) $$;
    create function network_economy.require_enabled() returns void language plpgsql as $$ begin return; end $$;
    create function network_economy.cosmetic_price(i network_economy.items) returns bigint language sql as $$ select i.price_override::bigint $$;
    create function network_economy.coin(a uuid,delta bigint,text,uuid,text) returns void language sql as $$
      update network_economy.wallet set balance=balance+delta where user_id=a $$;
    create function network_economy.grant_item(a uuid,p uuid,text,uuid) returns void language sql as $$
      insert into public.player_inventory values(a,p,1) on conflict do nothing $$;
    insert into network_economy.wallet values('${actor}',6500);
    insert into public.shop_products(id,item_metadata) values('${bundle}','{"completion_price":"proportional"}');
    insert into network_economy.items(product_id,price_override) values('${bundle}',5200);
  `);
  for (const sql of migrationFns) await db.exec(sql);
  for (let n = 1; n <= 5; n++) {
    await db.exec(`
      insert into public.shop_products(id,item_metadata) values('${part(n)}','{}');
      insert into network_economy.items(product_id,price_override) values('${part(n)}',1300);
      insert into network_economy.bundle_members values('${bundle}','${part(n)}');
    `);
  }
  const quoteBundle = async () => (await db.query('select network_economy.remaining_set_price($1,$2,5200) as price',
    [actor, bundle])).rows[0].price;
  const balance = async () => (await db.query('select balance from network_economy.wallet')).rows[0].balance;
  const buy = async (id, number, price) =>
    (await db.query('select public.network_purchase_v1($1,$2,$3) as receipt', [id, request(number), price])).rows[0].receipt;

  assert.equal(await quoteBundle(), 5200);
  assert.equal((await buy(part(1), 1, 1300)).price, 1300);
  assert.equal(await balance(), 5200);
  assert.equal(await quoteBundle(), 4160);
  await assert.rejects(buy(bundle, 2, 5200), /Price changed/);
  assert.equal(await balance(), 5200);
  const receipt = await buy(bundle, 2, 4160);
  assert.equal(receipt.price, 4160);
  assert.deepEqual(await buy(bundle, 2, 4160), receipt);
  assert.equal(await balance(), 1040);
  assert.equal(await quoteBundle(), null);
  const [owned] = (await db.query('select count(*)::int as count,min(quantity) as minimum,max(quantity) as maximum from public.player_inventory')).rows;
  assert.deepEqual(owned, { count: 6, minimum: 1, maximum: 1 });
  await assert.rejects(buy(part(1), 3, 1300), /Item already owned/);
  await db.query('update network_economy.items set published=false where product_id=$1', [part(2)]);
  await assert.rejects(buy(part(2), 4, 1300), /Item unavailable/);
  const report = { tested: 'Production quote and checkout SQL in local PostgreSQL WASM with fixture inventory and wallet',
    fullBundle: 5200, individual: 1300, remainingAfterOne: 4160, remainingAfterAll: null, sameRequestReceipt: true,
    finalBalance: 1040, grants: { bundle: 1, parts: 5, maxQuantity: 1 }, staleQuoteRejected: true,
    ownedPieceRepurchaseRejected: true, retiredProductPurchaseRejected: true };
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
  console.log(report);
} finally {
  await db.close();
}
