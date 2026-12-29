import { expect, test } from '@playwright/test';

import { seedNetworkSession } from './helpers/networkSession';

test('the Network Shop deep link shows the one-time USD FØLDED Host pass', async ({ page }) => {
  await page.goto('/#shop/poker');
  await expect(page.getByRole('heading', { name: 'Sign in to CRASHØUT' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Permanent host access' })).toHaveCount(0);
  await seedNetworkSession(page, 'Host pass QA');
  await page.route('**/functions/v1/poker-host-checkout', route => route.fulfill({ json: { available: false } }));
  await page.goto('/exchange/poker');
  const pass = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Permanent host access' }) });
  await expect(pass).toBeVisible();
  await expect(pass).toContainText('$25');
  await expect(pass).toContainText('USD');
  await expect(pass).toContainText('Playing bots and joining hosted games are free.');
  await expect(pass).toContainText('Host checkout is temporarily unavailable.');
  await expect(pass.getByRole('spinbutton')).toHaveCount(0);
  await expect(pass.getByRole('button', { name: 'Buy host access' })).toHaveCount(0);
});

test('the FØLDED section lists six skins without offering purchases or wallet spending', async ({ page }) => {
  await seedNetworkSession(page, 'Skins QA');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#shop/poker');
  await expect(page).toHaveURL(/\/exchange\/poker$/);
  await expect(page.getByRole('heading', { name: /^FØLDED$/ })).toBeVisible();
  const catalog = page.getByRole('region', { name: 'FØLDED skins' });
  await expect(catalog.getByRole('heading', { level: 3 })).toHaveText([
    'Default', 'Neon', 'Satanic', 'Baddie', 'Royalty', 'Junkie',
  ]);
  await expect(catalog.getByText('Included', { exact: true })).toHaveCount(1);
  await expect(catalog.getByText('Coming soon', { exact: true })).toHaveCount(5);
  await expect(catalog).toContainText('Purchases and in-game currency unlocks');
  await expect(catalog.getByRole('button')).toHaveCount(0);
  await expect(catalog.getByRole('spinbutton')).toHaveCount(0);
  for (const image of await catalog.locator('img').all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(512);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
