import { expect, test } from '@playwright/test';

test.use({ launchOptions: { executablePath: process.env.ASSET08_CHROMIUM } });

test('uses the dossier, confirmation modal and stash on a phone', async ({ page }) => {
  const url = process.env.VITE_SUPABASE_URL;
  if (!url || new URL(url).hostname !== '127.0.0.1') throw new Error('Run this fixture with a local API URL.');
  const player = 'e2000000-0000-4000-8000-000000000001';
  const mission = 'e2000000-0000-4000-8000-000000000002';
  const item = 'e2000000-0000-4000-8000-000000000003';
  const now = new Date().toISOString();
  const later = new Date(Date.parse(now) + 3600_000).toISOString();
  const weeklyReset = new Date(Date.parse(now) + (6 * 24 + 6) * 3600_000).toISOString();
  const starter = { level: 1, id: 'starter', name: 'Starter title', placeholder: false };
  const future = { level: 5, id: 'future', name: 'NetwØrk banner', placeholder: true };
  const ranks = [{ from: 1, to: 4, name: 'LURKER', color: '#A9B697', icon: 'shield' },
    { from: 5, to: 9, name: 'REGULAR', color: '#A9B697', icon: 'shield' }];
  let balance = 0;
  let claimed = false;
  let purchased = false;
  let equipped = false;
  let purchaseBody: Record<string, unknown> | undefined;
  const product = {
    id: item, name: 'Signal Banner', category: 'banner', description: 'A NetwØrk banner.',
    rarity: 'common', rarity_name: 'CØMMØN', color: '#37B66A', price: 50,
    featured: true, created_at: now, preview: null, asset: null, placeholder: false,
    source: 'purchase', eligible: true, games: [],
  };
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ player, now, url }) => {
    const expires = Math.floor(Date.now() / 1000) + 1800;
    localStorage.setItem(`sb-${new URL(url).hostname.split('.')[0]}-auth-token`, JSON.stringify({
      access_token: 'fixture-token', refresh_token: 'fixture-refresh', expires_at: expires,
      token_type: 'bearer', user: { id: player, aud: 'authenticated', created_at: now, user_metadata: {}, app_metadata: {} },
    }));
  }, { player, now, url });
  await page.route(url + '/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const name = path.split('/').at(-1);
    if (name === 'network_claim_v1') {
      expect(request.postDataJSON()).toEqual({ p_id: mission });
      claimed = true; balance = 100;
    }
    if (name === 'network_purchase_v1') {
      purchaseBody = request.postDataJSON();
      purchased = true; balance = 50;
    }
    if (name === 'network_equip_v1') {
      expect(request.postDataJSON()).toEqual({ p_context: 'network', p_category: 'banner', p_item: item });
      equipped = true;
    }
    const payload = name === 'network_member_economy_v1' ? {
      enabled: true, names: {}, balance, unclaimed: Number(!claimed),
      rep: { xp: claimed ? 150 : 0, level: 1, next: 500, floor: 0, rank: { name: 'LURKER', color: '#A9B697' } },
      daily_reset: later, weekly_reset: weeklyReset, server_now: now, reroll: true,
      missions: [{ id: mission, name: 'BAD COMPANY', description: 'Complete 2 eligible matches.',
        category: 'daily', game: 'killer-among-us', target: 2, count: 2, coin: 100, xp: 150,
        expires_at: later, rewards: [], status: claimed ? 'claimed' : 'completed' }],
      catalog: [product], stash: purchased ? [{ ...product, acquired_at: now, equipped: equipped ? ['network'] : [] }] : [],
      history: [], milestones: [{ ...starter, status: 'unlocked' }, { ...future, status: 'locked' }],
    } : name === 'network_economy_config_v1' ? {
      enabled: true, names: {}, catalog: [], rep_catalog: { ranks, milestones: [starter, future] },
    } : name === 'profiles' ? { id: player, player_id: 'TEST42', display_name: 'Fixture', username: 'fixture' }
      : name === 'user_roles' ? { role: 'player' } : name === 'user' ? { id: player } : [];
    await route.fulfill({ json: payload });
  });

  await page.goto('/#missions');
  await expect(page.getByRole('heading', { name: 'THE RAP SHEET' })).toBeVisible();
  await expect(page.getByLabel('Unclaimed rewards')).toHaveText('1 to claim');
  await expect(page.getByRole('tab', { name: 'Daily', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Daily', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Weekly', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.mission-summary')).toContainText(/6d [56]h/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByLabel('Status').selectOption('completed');
  await expect(page.getByRole('progressbar', { name: 'Progress for BAD COMPANY' })).toHaveAttribute('value', '2');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Claim', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Rewards claimed');
  await expect(page.getByLabel('Unclaimed rewards')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '100 CØIN', exact: true })).toBeVisible();
  const menu = page.getByRole('button', { name: 'Open navigation' });
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await menu.click();
  await nav.getByRole('link', { name: 'Progression', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'REP Progression' })).toBeVisible();
  await expect(page.getByText('150 lifetime XP')).toBeVisible();
  await expect(page.locator('.rep-tiers [aria-current="true"]')).toContainText('LURKER');
  await expect(page.getByText('Starter title')).toBeVisible();
  await expect(page.getByText('Artwork pending')).toBeVisible();
  await menu.click();
  await nav.getByRole('link', { name: 'THE BLACK MARKET', exact: true }).click();
  await page.getByRole('button', { name: 'Preview Signal Banner' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm purchase · 50 CØIN' }).click();
  expect(purchaseBody).toMatchObject({ p_product: item, p_quote: 50, p_request: expect.any(String) });
  await expect(page.getByRole('status').filter({ hasText: 'Signal Banner added' })).toBeVisible();
  await page.goto('/#stash');
  await page.getByRole('button', { name: 'Preview Signal Banner' }).click();
  await page.getByRole('button', { name: 'Equip', exact: true }).click();
  await expect(page.getByText(/Equipped · Purchased/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'THE STASH' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('keeps the existing shop available before economy migrations are installed', async ({ page }) => {
  const url = process.env.VITE_SUPABASE_URL;
  if (!url || new URL(url).hostname !== '127.0.0.1') throw new Error('Run this fixture with a local API URL.');
  const missingSchema = page.waitForResponse(response => response.url().endsWith('/rpc/network_economy_config_v1'));
  await page.route(url + '/rest/v1/rpc/network_economy_config_v1', route =>
    route.fulfill({ status: 404, json: { code: 'PGRST202', message: 'Function is not in the schema cache' } }));
  await page.goto('/#shop/poker');
  expect((await missingSchema).status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Permanent host access' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'THE BLACK MARKET' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'THE RAP SHEET' })).toHaveCount(0);
});
