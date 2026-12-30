import { catalogFixture } from './helpers/gameCatalog';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const player = 'e2000000-0000-4000-8000-000000000001';
const objective = 'e2000000-0000-4000-8000-000000000002';
const banner = 'e2000000-0000-4000-8000-000000000003';

async function fixture(page: Page, options: { emptyCatalog?: boolean; standardQueue?: boolean } = {}) {
  const api = process.env.VITE_SUPABASE_URL;
  if (!api || new URL(api).hostname !== '127.0.0.1') throw new Error('The economy fixture requires a local API URL.');
  const now = new Date().toISOString();
  const expires = new Date(Date.parse(now) + 3_600_000).toISOString();
  const weekly = new Date(Date.parse(now) + (6 * 24 + 6) * 3_600_000).toISOString();
  const catalog = options.emptyCatalog ? [] : [
    { id: banner, name: 'Signal Banner', category: 'banner', description: 'A NetwØrk banner.', rarity: 'common',
      rarity_name: 'COMMON', color: '#a3c99b', price: 50, featured: true, created_at: now,
      preview: '/art/network/headquarters.webp', asset: '/art/network/experience/exchange.svg',
      placeholder: false, source: 'purchase', eligible: true, games: [], collection_name: 'Afterimage' },
    { id: 'display-card-1', name: 'Low Light Table', category: 'table', description: 'A charcoal table surface.',
      rarity: 'rare', rarity_name: 'RARE', color: '#aac7e9', price: 125, featured: true, created_at: now,
      preview: '/art/network/poker-skins/default.webp', asset: '/art/network/poker-skins/default.webp',
      placeholder: false, source: 'purchase', eligible: true, games: ['poker'], collection_name: 'Afterimage' },
    { id: 'display-card-2', name: 'Terminal Frame', category: 'profile-border', description: 'A profile frame.',
      rarity: 'epic', rarity_name: 'EPIC', color: '#e3baeb', price: 175, featured: false, created_at: now,
      preview: '/art/network/experience/study.svg', asset: '/art/network/experience/study.svg',
      placeholder: false, source: 'purchase', eligible: true, games: [], collection_name: 'Signal studies' },
  ];
  const games = catalogFixture;
  const milestones = [
    { level: 1, id: 'starter', name: 'Starter title', placeholder: false, status: 'unlocked' },
    { level: 5, id: 'future', name: 'NetwØrk banner', placeholder: false, status: 'locked', preview: '/art/network/experience/vault.svg' },
    { level: 10, id: 'higher', name: 'Archive frame', placeholder: true, status: 'locked' },
    { level: 20, id: 'later', name: 'Signature title', placeholder: true, status: 'locked' },
  ];
  const ranks = [{ from: 1, to: 4, name: 'LURKER', color: '#A9B697', icon: 'shield' },
    { from: 5, to: 9, name: 'REGULAR', color: '#a9c6b9', icon: 'shield' },
    { from: 10, to: 50, name: 'LOCKED IN', color: '#ceb994', icon: 'shield' }];
  const baseline = { name: 'BAD COMPANY', description: 'Complete 2 eligible matches.', game: 'killer-among-us',
    target: 2, count: 2, coin: 100, xp: 150, expires_at: expires, rewards: [] };
  let balance = 0;
  let claimed = false;
  let purchased = false;
  let equipped = false;
  let purchaseBody: Record<string, unknown> | undefined;
  let rejectPurchase = false;
  const expiry = Math.floor(Date.now() / 1000) + 1800;
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const accessToken = encode({ alg: 'HS256', typ: 'JWT' }) + '.'
    + encode({ sub: player, role: 'authenticated', aud: 'authenticated', exp: expiry }) + '.Zml4dHVyZQ';
  await page.addInitScript(({ now, api, player, accessToken, expiry }) => {
    localStorage.setItem(`sb-${new URL(api).hostname.split('.')[0]}-auth-token`, JSON.stringify({
      access_token: accessToken, refresh_token: 'fixture-refresh', expires_at: expiry,
      token_type: 'bearer', user: { id: player, aud: 'authenticated', created_at: now, user_metadata: {}, app_metadata: {} },
    }));
  }, { now, api, player, accessToken, expiry });
  await page.route(api + '/**', async route => {
    const req = route.request();
    const name = new URL(req.url()).pathname.split('/').at(-1);
    const respond = (json: unknown) => route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (name === 'network_claim_v1') {
      expect(req.postDataJSON()).toEqual({ p_id: objective });
      claimed = true; balance = 100;
      return respond({ coin: 100, xp: 150 });
    }
    if (name === 'network_purchase_v1') {
      purchaseBody = req.postDataJSON();
      if (rejectPurchase) {
        rejectPurchase = false;
        return route.fulfill({ status: 409, json: { code: 'P0001', message: 'Could not confirm your purchase. Please retry.' },
          headers: { 'Access-Control-Allow-Origin': '*' } });
      }
      purchased = true; balance = 50;
      return respond({ item_id: banner });
    }
    if (name === 'network_profile_setup_v1') return respond({ selection: {}, published: false, cards: [] });
    if (name === 'network_save_profile_v1') {
      const args = req.postDataJSON();
      expect(args.p_slots).toEqual({ banner: equipped ? null : banner });
      equipped = args.p_slots.banner === banner;
      return respond(null);
    }
    if (name === 'network_equip_v1') {
      const args = req.postDataJSON();
      expect(args).toMatchObject({ p_context: 'network', p_category: 'banner' });
      equipped = args.p_item === banner;
      return respond(null);
    }
    if (name === 'network_degen_loadouts_v1') return respond({ loadouts: [] });
    if (name === 'network_member_economy_v1') return respond({
      enabled: true, names: { missions: 'THE RAP SHEET', market: 'THE BLACK MARKET', stash: 'THE STASH', street: 'STREET CRED' },
      balance, unclaimed: options.standardQueue ? 0 : Number(!claimed),
      ...(options.standardQueue ? { mission_queue: true, mission_next_at: expires } : { daily_reset: expires, reroll: true }),
      weekly_reset: weekly, server_now: now,
      rep: { xp: claimed ? 350 : 200, level: 1, next: 500, floor: 0, rank: { name: 'LURKER', color: '#A9B697' } },
      missions: options.standardQueue ? [
        { ...baseline, id: 'active', queue_slot: 1, name: 'Active objective', category: 'daily', count: 1, coin: 50,
          expires_at: null, status: 'in progress' },
        { ...baseline, id: 'reserve', queue_slot: 4, name: 'Reserve objective', category: 'daily', count: 0, coin: 50,
          expires_at: null, status: 'reserve' },
      ] : [
        { ...baseline, id: objective, category: 'daily', status: claimed ? 'claimed' : 'completed' },
        { ...baseline, id: 'daily-2', name: 'AFTER HOURS', category: 'daily', count: 1, status: 'in progress' },
        { ...baseline, id: 'weekly', name: 'LOCK IN', category: 'weekly', count: 0, expires_at: weekly, status: 'available' },
        { ...baseline, id: 'legacy', name: 'FIRST OFFENSE', category: 'street', count: 1, expires_at: null, status: 'in progress' },
      ],
      catalog, stash: purchased ? [{ ...catalog[0], acquired_at: now, equipped: equipped ? ['network'] : [] }] : [],
      history: purchased ? [{ id: 'ledger-1', delta: -50, reason: 'Signal Banner', source: 'purchase', created_at: now }] : [], milestones,
    });
    if (name === 'network_economy_config_v1') return respond({ enabled: true, names: {}, catalog, rep_catalog: { ranks, milestones } });
    if (name === 'get_network_progress') return respond({
      achievements: [
        { id: 'achievement-1', scope: 'game', game_key: 'shyst', name: 'Night Shift', description: 'Finish a verified run.',
          category: 'milestone', target_count: 1, progress_count: 1, awarded_at: now },
        { id: 'achievement-2', scope: 'network', game_key: null, name: 'In Good Company', description: 'Make five connections.',
          category: 'social', target_count: 5, progress_count: 2, awarded_at: null },
      ],
    });
    if (name === 'network_destination_catalog_v1') return respond(games);
    if (name === 'read_my_deoen_v1') return respond({ finish: 'flash', status: '', portrait: null });
    if (name === 'read_house_highlight_v1') return respond(null);
    if (name === 'read_network_feed_v1') return respond({ items: [
      { id: 'abcdef12-3456-4123-8123-abcdef123456', body: 'Anyone around for a late game?',
        audience: 'network', created_at: now, author: { username: 'scene', name: 'Scene', avatar: null },
        reaction_count: 3, reply_count: 1, reacted: false, mine: false },
    ], has_more: false });
    if (name === 'profiles') return respond({ id: player, player_id: 'TEST42', display_name: 'Riley Vale', username: 'riley' });
    if (name === 'user_roles') return respond({ role: 'player' });
    if (name === 'user') return respond({ id: player });
    return respond([]);
  });
  return { getPurchase: () => purchaseBody, rejectNext: () => { rejectPurchase = true; } };
}

async function capture(page: Page, info: TestInfo, name: string, width: number, fullPage = false) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.screenshot({ path: info.outputPath(name + '.png'), fullPage, animations: 'disabled' });
}

for (const width of [390, 1440]) {
  test(`connects Objectives, REP, Exchange, Vault and Legacy at ${width}px`, async ({ page }, info) => {
    test.setTimeout(100_000);
    page.setDefaultTimeout(10_000);
    const api = await fixture(page);
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.setViewportSize({ width, height: width === 390 ? 844 : 980 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#missions');
    await expect(page).toHaveURL(/\/objectives$/);
    await expect(page.getByRole('heading', { name: 'OBJECTIVES', exact: true })).toBeVisible();
    await expect(page.getByLabel('Unclaimed rewards')).toContainText('1 to claim');
    await page.getByRole('tab', { name: 'Daily', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Weekly', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.objective-summary')).toContainText(/6d [56]h/);
    await page.keyboard.press('ArrowLeft');
    await capture(page, info, '01-objectives-claimable', width, true);
    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByLabel('Status').selectOption('completed');
    await expect(page.getByRole('progressbar', { name: 'Progress for BAD COMPANY' })).toHaveAttribute('value', '2');
    await page.getByRole('button', { name: 'Claim', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Rewards claimed' })).toContainText('+150 XP');
    await expect(page.getByRole('status').filter({ hasText: 'Rewards claimed' })).toContainText('You actually did something.');
    await expect(page.getByLabel('Unclaimed rewards')).toHaveCount(0);
    await expect(page.getByRole('banner').getByRole('link', { name: '100 CØIN', exact: true })).toBeVisible();
    await capture(page, info, '02-objectives-reward-feedback', width);

    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    const menu = page.getByRole('button', { name: 'Open navigation' });
    if (width === 390) await menu.click();
    await expect(nav.getByRole('button', { name: 'MY NETWØRK' })).toBeVisible();
    await capture(page, info, '03-sidebar', width);
    await nav.getByRole('link', { name: 'REP', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'REP', exact: true })).toBeVisible();
    await expect(page.getByText('350 lifetime XP')).toBeVisible();
    await expect(page.locator('.rep-tiers [aria-current="true"]')).toContainText('LURKER');
    await capture(page, info, '04-rep-reward-track', width, true);
    await page.getByRole('button', { name: 'Preview NetwØrk banner', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Locked');
    await capture(page, info, '05-rep-milestone-detail', width);
    await page.keyboard.press('Escape');

    if (width === 390) await menu.click();
    await nav.getByRole('link', { name: 'THE EXCHANGE', exact: true }).click();
    await expect(page.getByRole('heading', { name: /THE\s*EXCHANGE/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Shop by game' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'New releases' })).toBeVisible();
    await capture(page, info, '06-exchange', width, true);
    await page.getByRole('main').getByRole('link', { name: 'FØLDED', exact: true }).click();
    await expect(page).toHaveURL(/\/exchange\/folded$/);
    await expect(page.getByRole('heading', { name: 'Permanent host access' })).toBeVisible();
    await capture(page, info, '07-game-store', width, true);
    await page.getByRole('button', { name: 'Preview Low Light Table', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Insufficient CØIN');
    await capture(page, info, '08-game-item-insufficient-balance', width);
    await page.keyboard.press('Escape');

    await page.goto('/black-market');
    await expect(page).toHaveURL(/\/exchange$/);
    await page.getByRole('searchbox', { name: 'Search cosmetics' }).fill('signal banner');
    await expect(page.getByRole('button', { name: 'Preview Low Light Table' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Preview Signal Banner', exact: true }).click();
    await capture(page, info, '09-product-detail', width);
    await page.getByRole('button', { name: 'On profile' }).click();
    await expect(page.getByRole('dialog').getByText('Riley Vale')).toBeVisible();
    await page.getByRole('button', { name: 'Buy · 50 CØIN', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Confirm purchase' })).toBeVisible();
    await capture(page, info, '10-purchase-confirmation', width);
    if (width === 390) {
      api.rejectNext();
      await page.getByRole('button', { name: 'Confirm purchase · 50 CØIN' }).click();
      await expect(page.getByRole('alert')).toContainText('Could not confirm your purchase');
      const first = api.getPurchase();
      expect(first?.p_request).toEqual(expect.any(String));
      await capture(page, info, '10b-purchase-error-and-retry', width);
      await page.getByRole('button', { name: 'Confirm purchase · 50 CØIN' }).click();
      expect(api.getPurchase()?.p_request).toBe(first?.p_request);
    } else {
      await page.getByRole('button', { name: 'Confirm purchase · 50 CØIN' }).click();
    }
    expect(api.getPurchase()).toMatchObject({ p_product: banner, p_quote: 50, p_request: expect.any(String) });
    await expect(page.getByRole('status').filter({ hasText: 'Signal Banner added' })).toContainText('Questionable financial decisions look good on you.');
    await page.goto('/stash');
    await expect(page).toHaveURL(/\/vault$/);
    await expect(page.getByRole('heading', { name: 'THE VAULT' })).toBeVisible();
    await capture(page, info, '11-vault', width, true);
    await page.getByRole('link', { name: 'Customize profile', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Customize profile' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Feature artwork', exact: true }).selectOption(banner);
    await capture(page, info, '12-profile-preview', width);
    await page.getByRole('button', { name: 'Save profile', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Profile saved.' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('combobox', { name: 'Feature artwork', exact: true })).toHaveValue(banner);
    await capture(page, info, '12b-profile-equipped', width);
    await page.getByRole('combobox', { name: 'Feature artwork', exact: true }).selectOption('');
    await page.getByRole('button', { name: 'Save profile', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Profile saved.' })).toBeVisible();
    await page.goto('/settings/account/wallet');
    await expect(page.getByRole('heading', { name: 'CØIN Wallet' })).toBeVisible();
    await expect(page.getByText('Signal Banner')).toBeVisible();
    await page.goto('/street-cred');
    await expect(page).toHaveURL(/\/legacy$/);
    await expect(page.getByRole('heading', { name: 'LEGACY' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Night Shift' })).toBeVisible();
    await capture(page, info, '13-legacy', width, true);
    await page.getByRole('button', { name: 'Locked', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Night Shift' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'In Good Company' })).toBeVisible();
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: 'riley', exact: true })).toBeVisible();
    await expect(page.getByRole('link', {name:'Add your DeØen'})).toHaveAttribute('href','/degen');
    await expect(page.getByRole('heading', {name:'Shit talk'})).toHaveCount(0);
    await page.goto('/hangout');
    await expect(page.getByRole('heading', { name: 'AFTERHØURS', exact: true })).toBeVisible();
    await expect(page.getByRole('main').getByText('Anyone around for a late game?')).toBeVisible();
    await capture(page, info, '14-hangout', width, true);
    await expect(page.getByRole('main')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

test('keeps destination commerce available when the central catalog is unavailable', async ({ page }) => {
  const api = process.env.VITE_SUPABASE_URL;
  if (!api || new URL(api).hostname !== '127.0.0.1') throw new Error('The economy fixture requires a local API URL.');
  await fixture(page, { emptyCatalog: true });
  await page.route(api + '/rest/v1/rpc/network_member_economy_v1', route =>
    route.fulfill({ status: 404, json: { code: 'PGRST202', message: 'Function is not in the schema cache' } }));
  await page.goto('/#shop/poker');
  await expect(page).toHaveURL(/\/exchange\/poker$/);
  await expect(page.getByRole('heading', { name: 'Permanent host access' })).toBeVisible();
  await expect(page.getByText('NetwØrk cosmetics are currently unavailable.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'OBJECTIVES', exact: true })).toHaveCount(0);
});


test('keeps the redesigned pages contained at 320px and at tablet width', async ({ page }, info) => {
  test.setTimeout(75_000);
  await fixture(page, { emptyCatalog: true });
  for (const width of [320, 768]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [route, heading] of [
      ['/exchange', 'THE EXCHANGE'], ['/vault', 'THE VAULT'], ['/rep', 'REP'],
      ['/objectives', 'OBJECTIVES'], ['/legacy', 'LEGACY'],
    ]) {
      await page.goto(route);
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (route === '/vault') await expect(page.getByText('No cosmetics in this view yet.')).toBeVisible();
      if (route === '/exchange') {
        await expect(page.getByRole('heading', { name: 'Shop by game' })).toBeVisible();
        await expect(page.getByRole('link', { name: /FØLDED table designs/i })).toHaveAttribute('href', '/exchange/folded');
        const tabs = page.getByRole('navigation', { name: 'Exchange departments' });
        expect(await tabs.evaluate(element => element.scrollWidth)).toBe(await tabs.evaluate(element => element.clientWidth));
        await expect(page.getByText('No NetwØrk cosmetics are on sale right now.')).toBeVisible();
        await capture(page, info, 'exchange-' + width, width);
      }
    }
  }
});


test('shows standard and reserve objectives with their server generation time', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fixture(page, { standardQueue: true });
  await page.goto('/objectives');
  await expect(page.getByRole('tab', { name: 'Standard', exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Next objective in')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Active objective' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reroll' })).toHaveCount(0);
  await page.getByText('Reserve objectives (1)').click();
  await expect(page.getByRole('heading', { name: 'Reserve objective' })).toBeVisible();
});
