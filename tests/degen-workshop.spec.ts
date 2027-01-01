import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockCompanionPlayback } from './helpers/companionPlayback';
import { localSql, seedNetworkSession } from './helpers/networkSession';
import type { Cosmetic } from '../src/degen/domain';

test.use({
  reducedMotion: 'reduce',
  launchOptions: {
    executablePath: process.env.ASSET08_CHROMIUM,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
});

test('swaps individual GLBs, resolves accessory fit, and previews coordinated sets', async ({ page }) => {
  const member = await seedNetworkSession(page, 'Workshop collection QA');
  localSql(`select network_economy.grant_item('${member}', product_id, 'test', null) from network_economy.degen_parts`);
  const downloaded: string[] = [];
  page.on('request', request => {
    if (request.url().endsWith('.glb')) downloaded.push(request.url().split('/').at(-1)!);
  });
  await page.goto('/degen');
  await expect(page.getByRole('heading', { name: /^De\s*Ø\s*en$/ })).toBeVisible({ timeout: 20000 });
  await expect(page.locator('canvas[data-state=ready]')).toBeVisible({ timeout: 15000 });
  expect(downloaded).toHaveLength(5);
  await expect(page.locator('.degen-card-art img').first()).toHaveAttribute('src', /\/assets\/degen\/v2\//);
  await expect(page.getByRole('button', { name: /Night Visor/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Street Icons Vanta Riot/ }).click();
  await expect(page.locator('.degen-stage-id h2')).toHaveText('Vanta Riot', { timeout: 15000 });
  await expect.poll(() => downloaded.slice(5)).toEqual(['02-head-vanta-riot.glb']);
  await page.getByRole('button', { name: 'Accessories', exact: true }).click();
  await page.getByRole('button', { name: /Dead Frequency/ }).click();
  await expect(page.locator('.degen-error')).toContainText('compatible attachment');
  await page.getByRole('button', { name: /Night Visor/ }).click();
  await expect(page.getByRole('button', { name: 'Remove Night Visor' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Night Visor' }).click();
  await expect(page.getByRole('button', { name: 'Remove Night Visor' })).toHaveCount(0);
  await page.getByRole('button', { name: /Night Visor/ }).click();
  await page.getByRole('button', { name: 'Body parts', exact: true }).click();
  await page.getByRole('button', { name: /Little Menaces Muckjaw/ }).click();
  await expect(page.locator('.degen-feedback')).toContainText('Removed Night Visor');
  await page.locator('.degen-set').filter({ hasText: 'Little Menaces' }).getByRole('button', { name: /Try on set|Preview set/ }).click();
  await expect(page.getByRole('button', { name: /torso Hazard Shell/ })).toBeVisible();
  await page.getByLabel('Preview animation').selectOption('wave');
  await page.getByRole('button', { name: 'Rotate right' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Reset camera' }).click();
  await page.getByRole('button', { name: 'Owned', exact: true }).click();
  await expect(page.getByRole('button', { name: /Little Menaces Muckjaw/ })).toBeVisible();
  const animation = page.getByLabel('Preview animation');
  const canvas = page.locator('.degen-stage canvas');
  await animation.selectOption('office-menace');
  await expect(canvas).toHaveAttribute('data-emote', 'office-menace');
  await expect(page.getByRole('button', { name: 'Replay animation' })).toHaveCount(0);
  await animation.selectOption('wave');
  await expect(canvas).not.toHaveAttribute('data-emote');
});

test('mobile deep links show an isolated try-on and fall back to a portrait without WebGL', async ({ page }) => {
  await seedNetworkSession(page, 'Workshop mobile QA');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      if (type.startsWith('webgl')) return null;
      return Reflect.apply(getContext, this, [type, ...args]);
    } as typeof getContext;
  });
  await page.goto('/degen?item=03-head-muckjaw');
  await expect(page.getByText('ITEM PREVIEW')).toBeVisible();
  await expect(page.locator('.degen-stage-id h2')).toHaveText('Muckjaw');
  await expect(page.getByRole('button', { name: 'Retry 3D preview' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: 'End preview' }).click();
  await expect(page.locator('.degen-stage-id h2')).toHaveText('Static Wraith');
});

test('takes a new member from empty Home through Equip and restores the active mixed loadout', async ({ page }, info) => {
  test.setTimeout(90_000);
  const api = process.env.VITE_SUPABASE_URL;
  test.skip(!api || new URL(api).hostname !== '127.0.0.1', 'Requires the local API fixture URL');
  const member = '97210000-0000-4000-8000-000000000021';
  const now = new Date().toISOString();
  const { items } = JSON.parse(await readFile('src/degen/catalog.json', 'utf8')) as { items: Cosmetic[] };
  const starter = items.filter(item => item.unlock === 'starter');
  const sale = items.find(item => item.id === '02-head-vanta-riot')!;
  const toProduct = (item: typeof sale) => ({
    id: item.id, name: item.name, category: 'degen-' + item.kind,
    asset: item.model.replace('/v2/', '/v1/'), preview: item.preview.replace('/v2/', '/v1/'),
    eligible: true, placeholder: false, price: 1300, games: [], equipped: [],
  });
  let claimed = false;
  let bought = false;
  const loadouts: { slot: number; name: string; items: Record<string, string>; active: boolean; revision: number }[] = [];
  await page.addInitScript(({ stamp, url, uuid }) => {
    localStorage.setItem('sb-' + new URL(url).hostname.split('.')[0] + '-auth-token', JSON.stringify({
      access_token: 'fixture-token', refresh_token: 'fixture-refresh', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: uuid, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: stamp },
    }));
  }, { stamp: now, url: api!, uuid: member });
  await page.route(api! + '/**', async route => {
    const req = route.request();
    const endpoint = new URL(req.url()).pathname.split('/').at(-1);
    const respond = (json: unknown) => route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (endpoint === 'profiles') return respond({ id: member, username: 'workshop_member', player_id: 'DQ0001' });
    if (endpoint === 'network_member_economy_v1') return respond({
      enabled: true, balance: bought ? 700 : 2000, catalog: [toProduct(sale)],
      stash: [...(claimed ? starter : []), ...(bought ? [sale] : [])].map(toProduct),
    });
    if (endpoint === 'network_degen_loadouts_v1') return respond({ loadouts });
    if (endpoint === 'network_degen_claim_starter_v1') { claimed = true; return respond(null); }
    if (endpoint === 'network_purchase_v1') {
      expect(req.postDataJSON()).toMatchObject({ p_product: sale.id, p_request: expect.any(String), p_quote: 1300 });
      bought = true;
      return respond({ id: sale.id, price: 1300 });
    }
    if (endpoint === 'network_degen_save_v1') {
      const body = req.postDataJSON();
      const previous = loadouts.findIndex(item => item.slot === body.p_slot);
      expect(body.p_revision).toBe(previous < 0 ? 0 : loadouts[previous].revision);
      expect([starter[0].id, ...(bought ? [sale.id] : [])]).toContain(body.p_items.head);
      loadouts.forEach(item => { item.active = false; });
      const entry = { slot: body.p_slot, name: body.p_name, items: body.p_items, active: true, revision: body.p_revision + 1 };
      if (previous < 0) loadouts.push(entry);
      else loadouts[previous] = entry;
      return respond({ loadouts });
    }
    return respond([]);
  });
  await mockCompanionPlayback(page, member);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/home');
  await expect(page.getByLabel('Your Workshop figure')).toHaveCount(0);
  await page.getByRole('link', { name: 'Add your DeØen' }).click();
  await page.getByRole('textbox', { name: 'Loadout name' }).fill('Original');
  await page.getByRole('button', { name: 'Equip', exact: true }).click();
  await expect(page.locator('.degen-feedback').getByRole('link', { name: 'Return Home' })).toBeVisible({ timeout: 20_000 });
  expect(claimed).toBe(true);
  await expect(page.locator('.resident img')).toHaveAttribute('src', '/assets/degen/v2/designer-vinyl-base.webp');
  await expect(page).toHaveURL(/\/degen$/);
  await page.locator('.degen-stage').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('workshop-equipped.png') });
  await page.getByRole('link', { name: 'Return Home' }).click();
  await expect(page.getByLabel('Your Workshop figure')).toBeVisible();
  await expect(page.locator('.resident img')).toHaveAttribute('src', '/assets/degen/v2/designer-vinyl-base.webp');
  await page.screenshot({ path: info.outputPath('equipped-mobile.png') });
  await page.getByRole('link', { name: 'Customize DeØen' }).click();
  await page.getByRole('button', { name: /Street Icons Vanta Riot/ }).click();
  await expect(page.getByText('ITEM PREVIEW')).toBeVisible();
  await expect(page.locator('.resident img')).toHaveAttribute('src', '/assets/degen/v2/designer-vinyl-base.webp');
  await expect(page.getByRole('button', { name: 'Equip', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: /Acquire/ }).click();
  await page.getByRole('button', { name: 'Confirm purchase' }).click();
  await expect(page.getByText('Vanta Riot added to your Vault.')).toBeVisible();
  await page.getByLabel('Saved loadout').selectOption('2');
  await page.getByRole('button', { name: /Street Icons Vanta Riot/ }).click();
  await expect(page.getByRole('button', { name: 'End preview' })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Loadout name' }).fill('Riot Mix');
  await page.getByRole('button', { name: 'Equip', exact: true }).click();
  await expect(page.locator('.degen-feedback').getByRole('link', { name: 'Return Home' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.resident [data-item="02-head-vanta-riot"]')).toBeVisible();
  await page.getByRole('link', { name: 'Return Home' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.reload();
  await expect(page.getByLabel('Your Workshop figure')).toBeVisible();
  await expect(page.locator('.app-header img[src$="02-head-vanta-riot.webp"]')).toHaveCount(1);
  await expect(page.locator('.resident')).toHaveAttribute('data-pose', 'still');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.resident canvas[data-state=ready]')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.resident')).toHaveAttribute('data-pose', 'walk', { timeout: 15000 });
  await page.getByRole('button', { name: 'Pause scene motion' }).click();
  await expect(page.locator('.resident')).toHaveAttribute('data-pose', 'still');
  const activeCanvas = await page.locator('.resident canvas[data-state=ready]').elementHandle();
  await page.getByRole('link', { name: 'Find players' }).click();
  await expect(page).toHaveURL(/\/people$/);
  expect(await page.locator('.resident canvas[data-state=ready]').evaluate((node, before) => node === before, activeCanvas)).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL(/\/home$/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('.resident .figure-paperdoll [data-item="02-head-vanta-riot"]')).toBeVisible();
  await expect(page.locator('.resident .figure-paperdoll i')).toHaveCount(5);
  await page.getByRole('link', { name: 'Customize DeØen' }).click();
  await expect(page.locator('.degen-stage-id h2')).toHaveText('Vanta Riot', { timeout: 15000 });
  await expect(page.getByLabel('Saved loadout')).toHaveValue('2');
  await page.getByLabel('Saved loadout').selectOption('1');
  await expect(page.locator('.degen-stage-id h2')).toHaveText('Static Wraith');
});
