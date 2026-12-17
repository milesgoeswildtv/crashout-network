import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const member = 'e2400000-0000-4000-8000-000000000021';
const layoutId = 'e2400000-0000-4000-8000-000000000022';
const bannerId = 'e2400000-0000-4000-8000-000000000023';
const ringId = 'e2400000-0000-4000-8000-000000000024';
const offerId = 'e2400000-0000-4000-8000-000000000027';
const frame = '/assets/profile/ring-study.svg';
const study = '/assets/profile/layout-study.svg';
const names = ['THE ORIGINAL', 'CENTERSTAGE', 'MONOLITH', 'OFF KILTER', 'IMMERSION', 'OBSESSION'];

async function profileFixture(page: Page, role: 'player' | 'admin' = 'player', sellLayout = false) {
  const api = process.env.VITE_SUPABASE_URL;
  if (!api || new URL(api).hostname !== '127.0.0.1') throw new Error('Profile QA requires the local fixture API.');
  const subscriptions = new Map<string, string>();
  const stamp = new Date().toISOString();
  const ownership = [layoutId, bannerId, ringId];
  const item = (id: string, category: string, name: string) => ({
    id, category, name, description: name, rarity: 'rare', rarity_name: 'Rare', color: '#a8bcd9',
    price: null, games: [], equipped: subscriptions.get(category) === id ? ['network'] : [],
    acquired_at: stamp, created_at: stamp, eligible: true, placeholder: false,
  });
  const profile = { id: member, player_id: 'PROF21', display_name: 'Alexandria North of the NetwØrk', username: 'the_longest_profile_name_21',
    avatar_url: null, joined_at: stamp, friend_count: 2 };
  let saved = { selection: {}, published: false };
  let saveCount = 0;
  let purchased = false;
  await page.addInitScript(({ member, api, stamp }) => localStorage.setItem('sb-' + new URL(api).hostname.split('.')[0] + '-auth-token', JSON.stringify({
    access_token: 'fixture-token', refresh_token: 'fixture-refresh', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: member, aud: 'authenticated', created_at: stamp, app_metadata: {}, user_metadata: {} },
  })), { member, api, stamp });
  await page.route(api + '/**', async route => {
    const req = route.request();
    const name = new URL(req.url()).pathname.split('/').at(-1);
    const respond = (value: unknown) => route.fulfill({ json: value, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Range': '*/0' } });
    const banner = { ...item(bannerId, 'banner', 'Calibration wide'), asset: study };
    const layout = { ...item(layoutId, 'profile-layout', 'CENTERSTAGE'), layout_key: 'centerstage', asset: null };
    const offer = { ...item(offerId, 'profile-layout', 'MONOLITH'), layout_key: 'monolith', asset: null, price: 125 };
    const ring = { ...item(ringId, 'avatar-frame', 'Alignment ring'), asset: frame };
    const rep = { level: 7, xp: 2200, floor: 2000, next: 2600, rank: { name: 'VETERAN' } };
    if (name === 'network_member_economy_v1') return respond({ enabled: true, balance: purchased ? 75 : 200,
      catalog: sellLayout ? [offer] : [], stash: [banner, layout, ring, ...(purchased ? [offer] : [])], rep });
    if (name === 'network_economy_config_v1') return respond({ enabled: true, catalog: [] });
    if (name === 'profiles' || name === 'get_public_player_profile') return respond(profile);
    if (name === 'user_roles') return respond({ role });
    if (name === 'network_destination_catalog_v1') return respond([{ slug: 'poker', name: 'PØker', availability: 'available', cover_url: '/art/network/poker-room.webp' }]);
    if (name === 'network_profile_layouts_v1') return respond([{ id: layoutId, key: 'centerstage', name: 'CENTERSTAGE', rarity: 'common', rarity_name: 'Common' }]);
    if (name === 'network_profile_setup_v1') return respond(saved);
    if (name === 'network_purchase_v1') {
      expect(sellLayout && !purchased).toBe(true);
      expect(req.postDataJSON()).toMatchObject({ p_product: offerId, p_quote: 125, p_request: expect.any(String) });
      purchased = true;
      ownership.push(offerId);
      return respond({ item_id: offerId });
    }
    if (name === 'network_equip_v1') {
      expect(purchased).toBe(true);
      expect(req.postDataJSON()).toMatchObject({ p_context: 'network', p_category: 'profile-layout', p_item: offerId });
      subscriptions.set('profile-layout', offerId);
      return respond(null);
    }
    if (name === 'get_network_progress') return respond({ achievements: [{
      id: 'e2400000-0000-4000-8000-000000000026', name: 'Night Shift', description: 'Play the late set.', awarded_at: stamp,
    }] });
    if (name === 'network_save_profile_v1') {
      const data = req.postDataJSON();
      for (const [slot, id] of Object.entries(data.p_slots)) {
        expect(id === null || ownership.includes(String(id))).toBe(true);
        if (id) subscriptions.set(slot, String(id));
        else subscriptions.delete(slot);
      }
      saved = { selection: data.p_showcases, published: data.p_published };
      saveCount++;
      return respond(null);
    }
    if (name === 'network_profile_cosmetics_v1') return respond({ PROF21: {
      items: { 'profile-layout': layout, 'avatar-frame': ring }, rep: null, showcases: [],
    } });
    return respond([]);
  });
  return { saves: () => saveCount };
}

test('previews six distinct profile architectures on desktop and mobile', async ({ page }, info) => {
  test.setTimeout(90_000);
  await profileFixture(page, 'admin');
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/administration/profile-studio');
  await expect(page.getByRole('heading', { name: 'Profile Creator Studio' })).toBeVisible();
  const profile = page.locator('.modular-profile');
  const layout = page.getByRole('combobox', { name: 'Layout', exact: true });
  const geometry = new Set<string>();
  for (const view of ['Desktop', 'Mobile'] as const) {
    await page.getByRole('button', { name: view, exact: true }).click();
    for (const label of names) {
      await layout.selectOption({ label });
      await expect(profile).toHaveAttribute('data-layout', label === 'THE ORIGINAL' ? 'original' : label.toLowerCase().replace(' ', '-'));
      expect(await profile.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      if (label === 'IMMERSION') {
        const shell = (await profile.boundingBox())!;
        const art = (await profile.locator('.profile-art').boundingBox())!;
        expect(art.width).toBeCloseTo(shell.width, 0);
        expect(art.height).toBeCloseTo(shell.height - 1, 0);
      }
      if (view === 'Desktop') geometry.add(await profile.evaluate(node => {
        const section = node.getBoundingClientRect();
        return ['.profile-art', '.profile-portrait', '.profile-identity'].map(selector => {
          const box = node.querySelector(selector)!.getBoundingClientRect();
          return [box.x - section.x, box.y - section.y, box.width, box.height].map(Math.round).join(',');
        }).join('|');
      }));
      if (process.env.PROFILE_EVIDENCE === '1') {
        await page.evaluate(async () => { await document.fonts.ready; });
        await profile.screenshot({ path: info.outputPath(view.toLowerCase() + '-' + label.toLowerCase().replaceAll(' ', '-') + '.png') });
      }
    }
  }
  expect(geometry.size).toBe(6);
  await page.getByRole('button', { name: 'Small avatar' }).click();
  expect((await profile.locator('.profile-portrait').boundingBox())!.width).toBe(44);
  await page.getByRole('combobox', { name: 'Asset category', exact: true }).selectOption('banner');
  await layout.selectOption({ label: 'OBSESSION' });
  await page.getByRole('combobox', { name: 'Artwork role', exact: true }).selectOption('showcase');
  await page.getByLabel('Import artwork').setInputFiles({ name: 'diagnostic.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="10" fill="lime"/></svg>') });
  await expect(profile.locator('.profile-art img[src^="blob:"]')).toBeVisible();
  expect(await page.getByLabel('Asset manifest').inputValue()).toContain('/assets/profile/diagnostic.svg');
  const variant = page.getByRole('combobox', { name: 'Variant', exact: true });
  const renderedVariant = profile.locator('.profile-art .profile-media img');
  const firstImage = await renderedVariant.getAttribute('src');
  await variant.selectOption({ label: 'New variant' });
  await page.getByLabel('Import artwork').setInputFiles({ name: 'alternate.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="orange"/></svg>') });
  await expect(renderedVariant).not.toHaveAttribute('src', firstImage!);
  await variant.selectOption('0');
  await expect(renderedVariant).toHaveAttribute('src', firstImage!);
  await page.getByLabel('Import artwork').setInputFiles(fileURLToPath(new URL('./fixtures/profile-motion.webp', import.meta.url)));
  await page.getByRole('combobox', { name: 'Media type', exact: true }).selectOption('animated-image');
  await expect(profile.locator('.profile-art .profile-media[data-active="true"] img[src^="blob:"]')).toBeVisible();
  await page.getByLabel('Import artwork').setInputFiles(fileURLToPath(new URL('./fixtures/profile-motion.webm', import.meta.url)));
  await expect.poll(() => profile.locator('video').evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await page.getByLabel('Reduced motion').check();
  await expect(profile.locator('video')).toHaveCount(0);
  await expect(profile.locator('.profile-art .profile-media img[src="' + study + '"]')).toBeVisible();
  await page.getByLabel('Reduced motion').uncheck();
  await page.getByRole('combobox', { name: 'Asset category', exact: true }).selectOption('profile-ambient');
  await page.getByRole('combobox', { name: 'Media type', exact: true }).selectOption('effect');
  await page.getByRole('combobox', { name: 'Effect', exact: true }).selectOption('embers');
  await expect(profile.locator('.profile-procedure[data-effect="embers"]')).toHaveCount(1);
  await page.getByLabel('Reduced motion').check();
  await expect(profile.locator('.profile-procedure')).toHaveCount(0);
  await page.getByLabel('Reduced motion').uncheck();
  await page.getByRole('combobox', { name: 'Asset category', exact: true }).selectOption('profile-entrance');
  await page.getByRole('combobox', { name: 'Media type', exact: true }).selectOption('effect');
  await page.getByRole('combobox', { name: 'Effect', exact: true }).selectOption('illumination');
  await expect(profile.locator('.profile-entrance')).toHaveCount(0);
  await page.getByRole('button', { name: 'Replay animation' }).click();
  await expect(profile.locator('.profile-entrance')).toHaveCount(1);
  await expect(profile.locator('.profile-entrance')).toHaveCount(0);
});

test('keeps preview and equipment separate, saves independently, and protects creator tools', async ({ page }, info) => {
  test.setTimeout(60_000);
  const fixture = await profileFixture(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings/account/customize');
  await expect(page.getByRole('heading', { name: 'Customize profile' })).toBeVisible();
  const stage = page.locator('.modular-profile').first();
  await expect(stage).toHaveAttribute('data-layout', 'original');
  await page.getByRole('combobox', { name: 'Feature artwork', exact: true }).selectOption(bannerId);
  await page.getByRole('combobox', { name: 'Avatar ring', exact: true }).selectOption(ringId);
  await expect(stage.locator('.profile-art img[src="' + study + '"]')).toBeVisible();
  await page.getByRole('button', { name: /^MONOLITH/ }).click();
  await expect(stage).toHaveAttribute('data-layout', 'monolith');
  await expect(stage.locator('.profile-art img[src="' + study + '"]')).toHaveCount(0);
  await expect(page.getByText('Hidden on this layout:', { exact: false })).toContainText('Feature artwork');
  await expect(page.getByRole('button', { name: 'Save profile' })).toBeDisabled();
  expect(fixture.saves()).toBe(0);

  await page.getByRole('button', { name: /^CENTERSTAGE/ }).click();
  await page.getByRole('combobox', { name: 'Achievement', exact: true }).selectOption({ label: 'Night Shift' });
  await page.getByLabel('Share selected showcases').check();
  await expect(stage.getByText('Night Shift')).toBeVisible();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved.', { exact: true })).toBeVisible();
  expect(fixture.saves()).toBe(1);
  await page.reload();
  await expect(stage).toHaveAttribute('data-layout', 'centerstage');
  await expect(page.getByRole('combobox', { name: 'Feature artwork', exact: true })).toHaveValue(bannerId);
  await expect(stage.locator('.profile-ring img')).toHaveAttribute('src', frame);
  await page.getByRole('button', { name: 'Reset preview' }).click();
  await expect(stage).toHaveAttribute('data-layout', 'original');
  await page.getByRole('button', { name: 'Cancel changes' }).click();
  await expect(stage).toHaveAttribute('data-layout', 'centerstage');
  if (process.env.PROFILE_EVIDENCE === '1') await page.screenshot({ path: info.outputPath('member-studio-mobile.png'), fullPage: true });

  await page.goto('/people/PROF21');
  await expect(page.locator('.public-profile-card .modular-profile')).toHaveAttribute('data-layout', 'centerstage');
  await expect(page.locator('.public-profile-card .profile-showcases')).not.toContainText('Night Shift');
  await expect(page.locator('.public-profile-card .profile-rep')).toHaveCount(0);
  await page.goto('/administration/profile-studio');
  await expect(page.getByText('Administrator access is required.')).toBeVisible();
  await expect(page.getByLabel('Import artwork')).toHaveCount(0);
});

test('previews a published layout, purchases it in The Exchange and equips it in The Vault', async ({ page }, info) => {
  await profileFixture(page, 'player', true);
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto('/exchange/profile-layouts');
  const product = page.locator('.profile-catalog article').filter({ has: page.getByRole('heading', { name: 'MONOLITH', exact: true }) });
  await product.getByRole('button', { name: 'View layout' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.modular-profile')).toHaveAttribute('data-layout', 'monolith');
  if (process.env.PROFILE_EVIDENCE === '1') await page.screenshot({ path: info.outputPath('exchange-layout-preview.png') });
  await dialog.getByRole('button', { name: /^Buy/ }).click();
  await dialog.getByRole('button', { name: /^Confirm purchase/ }).click();
  await expect(page.getByText(/^MONOLITH added to/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/vault/profile-layouts');
  await product.getByRole('button', { name: 'Manage layout' }).click();
  await expect(dialog.locator('.modular-profile')).toHaveAttribute('data-layout', 'monolith');
  await dialog.getByRole('button', { name: 'Equip', exact: true }).click();
  await expect(page.getByText('MONOLITH equipped.', { exact: true })).toBeVisible();
  await product.getByRole('button', { name: 'Manage layout' }).click();
  await expect(dialog.getByRole('button', { name: 'Unequip', exact: true })).toBeVisible();
  if (process.env.PROFILE_EVIDENCE === '1') await page.screenshot({ path: info.outputPath('vault-equipped-layout-mobile.png') });
});
