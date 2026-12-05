import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { localSql, seedNetworkSession } from './helpers/networkSession';

const currency = 'Currency test units';

function fixture(player: string) {
  const suffix = randomUUID().slice(0, 8);
  const item = 'qa-frame-' + suffix;
  const title = 'qa-title-' + suffix;
  const mission = randomUUID();
  const listing = randomUUID();
  const event = randomUUID();
  localSql(`
    update economy.settings set currency_name='${currency}',currency_symbol='T',enabled=true,daily_reward_cap=20;
    select economy.post('${player}',100,'grant','browser-qa','fixture');
    insert into economy.items(key,name,category,state,acquisition) values
      ('${item}','Fixture violet frame','profile-borders','released','store'),
      ('${title}','Fixture event title','titles','released','mission');
    insert into economy.compatibility(item,experience,category,slot,asset_key,asset_version,active) values
      ('${item}','network','profile-borders','border','fixture-frame',1,true);
    insert into economy.listings(id,name,description,state,featured,price,stock)
      values('${listing}','Fixture violet frame','Isolated browser QA artwork placeholder','published',true,35,1);
    insert into economy.listing_items values('${listing}','${item}');
    insert into economy.missions(id,key,title,track,experience,state,starts_at,currency)
      values('${mission}','qa-event-${suffix}','Fixture side quest reward','network','network','published',now()-interval '1 minute',5);
    insert into economy.objectives(mission,step,label,code,experience,distinct_by,target)
      values('${mission}',1,'Lock in a side quest','event_rsvp','network','event_id',1);
    insert into economy.mission_items values('${mission}','${title}');
    insert into public.network_events(id,kind,title,description,starts_at,ends_at)
      values('${event}','giveaway','Fixture economy side quest','Local QA only.',now()+interval '1 hour',now()+interval '2 hours');
    insert into public.network_event_rsvps(user_id,event_id) values('${player}','${event}');
  `);
}

async function go(page: Page, section: string) {
  const name = section === 'shop' ? 'Store' : section === 'inventory' ? 'Inventory' : 'Missions';
  await page.getByRole('navigation', { name: 'Economy' }).getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: name+'.' })).toBeVisible();
}

test('purchases, equips, and claims through the account economy on desktop and mobile', async ({ page }, info) => {
  const player = await seedNetworkSession(page, 'Economy QA Member');
  fixture(player);
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto('/#shop');
  await expect(page.locator('.economy-balance')).toContainText('100 T');
  await page.getByRole('button', { name: 'Featured', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search' }).fill('violet frame');
  const card = page.getByRole('article').filter({ hasText: 'Fixture violet frame' });
  await expect(card).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('economy-store-desktop.png'), fullPage: true });
  await card.getByRole('button', { name: 'View details for Fixture violet frame' }).click();
  const detail = page.getByRole('dialog', { name: 'Fixture violet frame' });
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Purchase', exact: true }).click();
  await detail.getByRole('button', { name: 'Confirm purchase', exact: true }).click();
  await expect(page.getByText('Purchase complete. Your items are in Inventory.')).toBeVisible();
  await expect(page.locator('.economy-balance')).toContainText('65 T');

  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, 'inventory');
  const owned = page.getByRole('article').filter({ hasText: 'Fixture violet frame' });
  await owned.getByRole('button', { name: 'View item Fixture violet frame' }).click();
  await detail.getByRole('button', { name: 'Equip', exact: true }).click();
  await expect(detail.getByRole('button', { name: 'Unequip', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(owned.getByText('Equipped', { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0,0));
  await page.screenshot({ path: info.outputPath('economy-inventory-mobile.png'), fullPage: true });
  await page.goto('/#account');
  await expect(page.getByText('Profile border · Fixture violet frame', { exact: true })).toBeVisible();
  await page.goto('/#inventory');

  await go(page, 'missions');
  const mission = page.getByRole('article').filter({ hasText: 'Fixture side quest reward' });
  await expect(mission.getByText('Claimable', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('economy-missions-mobile.png'), fullPage: true });
  await mission.getByRole('button', { name: 'Claim reward' }).click();
  await expect(page.getByText('Reward claimed.', { exact: true })).toBeVisible();
  await expect(page.locator('.economy-balance')).toContainText('70 T');
  await go(page, 'inventory');
  await expect(page.getByRole('heading', { name: 'Fixture event title' })).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.goto('/#economy-admin');
  await expect(page.getByText('Administrator access is required.')).toBeVisible();
});

test('serializes concurrent purchases and allows only the recorded request to replay', async ({ page }) => {
  const player = await seedNetworkSession(page, 'Economy QA Concurrent');
  const suffix = randomUUID().slice(0, 8);
  const listings = [randomUUID(), randomUUID()];
  const items = ['qa-race-alpha-'+suffix, 'qa-race-beta-'+suffix];
  localSql(`
    update economy.settings set currency_name='${currency}',currency_symbol='T',enabled=true,initial_distribution=0;
    select economy.post('${player}',50,'grant','browser-qa','race-fixture');
    insert into economy.items(key,name,category,state,acquisition) values
      ('${items[0]}','Race Alpha','collectibles','released','store'),('${items[1]}','Race Beta','collectibles','released','store');
    insert into economy.listings(id,name,state,price,stock) values
      ('${listings[0]}','Race Alpha','published',40,1),('${listings[1]}','Race Beta','published',40,1);
    insert into economy.listing_items values ('${listings[0]}','${items[0]}'),('${listings[1]}','${items[1]}');
  `);
  await page.goto('/#shop');
  await expect(page.locator('.economy-balance')).toContainText('50 T');
  const requests = listings.map(listing => ({ p_listing: listing, p_version: 1, p_request: randomUUID() }));
  const result = await page.evaluate(async ({ url, key, requests }) => {
    const authKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
    const token = JSON.parse(localStorage.getItem(authKey)!).access_token;
    const headers = { 'content-type': 'application/json', apikey: key, authorization: 'Bearer '+token };
    const buy = (body: typeof requests[number]) => fetch(url+'/rest/v1/rpc/economy_buy_v1',
      { method: 'POST', headers, body: JSON.stringify(body) }).then(response => response.json());
    const batch = await Promise.all(requests.map(buy));
    const winner = batch.findIndex(result => result.ok === true);
    return { batch, replay: winner === -1 ? null : await buy(requests[winner]) };
  }, { url: process.env.VITE_SUPABASE_URL!, key: process.env.VITE_SUPABASE_ANON_KEY!, requests });
  expect(result.batch.filter(r => r.ok)).toHaveLength(1);
  expect(result.batch.filter(r => !r.ok)).toEqual([{ ok: false, error: 'insufficient_balance' }]);
  expect(result.replay?.replayed).toBe(true);
  await page.reload();
  await expect(page.locator('.economy-balance')).toContainText('10 T');
});


test('administrators save an unpublished item and inspect economy reports', async ({ page }, info) => {
  const player = await seedNetworkSession(page, 'Economy QA Admin');
  localSql(`update public.user_roles set role='admin' where user_id='${player}'`);
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto('/#economy-admin');
  const control = page.getByRole('combobox', { name: 'Control area' });
  await control.selectOption('item');
  await page.getByLabel('Stable identifier').fill('qa-admin-'+randomUUID().slice(0,8));
  await page.getByLabel('Name', { exact: true }).fill('Fixture draft item');
  await page.getByLabel('Category', { exact: true }).fill('collectibles');
  await page.getByLabel('State', { exact: true }).selectOption('draft');
  await page.getByLabel('Acquisition', { exact: true }).selectOption('store');
  await page.getByRole('button', { name: 'Save item catalog' }).click();
  await expect(page.getByText('Saved. The action was recorded in the audit log.')).toBeVisible();
  await page.getByText(/Existing records/).click();
  await expect(page.getByText('Fixture draft item · draft', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('economy-admin-desktop.png'), fullPage: true });
  await control.selectOption('analytics');
  await expect(page.getByText('Outstanding', { exact: true })).toBeVisible();
});
