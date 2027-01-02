import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { seedNetworkSession } from './helpers/networkSession';

test('uses a test-only Network session, records a launch, and enforces administration', async ({ page }) => {
  test.setTimeout(60_000);
  const url = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SERVICE_ROLE_KEY;
  if (!url || !serviceKey || new URL(url).hostname !== '127.0.0.1') {
    throw new Error('Browser identity tests require a local Supabase stack.');
  }
  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const target = 'https://foldedpoker.com/';
  await page.route(target, route => route.fulfill({ body: 'Test destination' }));

  const userId = await seedNetworkSession(page, 'Network QA');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hangout');
  await expect(page.getByRole('heading', { name: 'AFTERHØURS' })).toBeVisible();
  const menu = page.getByRole('button', { name: 'Open navigation' });
  await menu.click();
  const close = page.getByRole('button', { name: 'Close navigation' });
  await expect(close).toBeFocused();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await close.press('Escape');
  await expect(menu).toBeFocused();
  await page.goto('/hangout/community');
  await expect(page.getByRole('heading', { name: 'Network QA' })).toBeVisible();
  await expect(page.locator('.hub-player-id')).toHaveText(/PLAYER ID\s+[A-Z0-9]{6}/);
  await expect(page.locator('.compact-cards h3')).toHaveText(['DEGEN KILLERS CLUB','FØLDED','SabØtage']);

  await page.goto('/#admin');
  await expect(page.getByText('Staff access is required.')).toBeVisible();
  await page.goto('/#destinations');
  await expect(page.locator('.destination-card h2')).toHaveText(['DEGEN KILLERS CLUB','FØLDED','SabØtage']);
  const arcade = page.locator('.destination-card').filter({ hasText: 'SabØtage' });
  await expect(arcade.getByText('Coming soon', { exact: true })).toBeVisible();
  await expect(arcade.getByRole('link', { name: /Enter|Play/ })).toHaveCount(0);
  const horror = page.locator('.destination-card').filter({ hasText: 'DEGEN KILLERS CLUB' });
  await expect(horror.getByText('Playtest', { exact: true })).toBeVisible();
  await expect(horror.getByRole('link', { name: 'Enter DEGEN KILLERS CLUB' }))
    .toHaveAttribute('href', 'https://degenkillersclub.com/realtime/');
  await page.goto('/games/poker');
  await expect(page.getByRole('heading', { name: 'FØLDED', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Enter FØLDED' }).click();
  await expect(page).toHaveURL(target);
  await page.goto('/#dashboard');
  await expect(page.locator('.hub-stats dd').first()).toHaveText('1');
  await expect(page.getByText('Recently visited')).toBeVisible();
  await expect(page.locator('.hub-resume')).toContainText('FØLDED');

  const { error: roleError } = await service.from('user_roles').update({ role: 'admin' }).eq('user_id', userId);
  expect(roleError).toBeNull();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#admin');
  const availability = page.getByRole('combobox', { name: 'Availability for SabØtage', exact: true });
  await availability.selectOption('maintenance');
  await expect(page.getByText('Availability updated.')).toBeVisible();
  const title = `Network notice ${userId.slice(0, 8)}`;
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Message', { exact: true }).fill('The arcade is undergoing scheduled maintenance.');
  await page.getByRole('button', { name: 'Publish announcement' }).click();
  await expect(page.getByRole('button', { name: `Withdraw ${title}` })).toBeVisible();

  await page.goto('/#dashboard');
  await expect(page.locator('.hub-news').getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'SabØtage · Maintenance' })).toBeVisible();
  await page.goto('/#admin');
  await page.getByRole('button', { name: `Withdraw ${title}` }).click();
  await expect(page.getByText('Announcement withdrawn.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Availability for SabØtage', exact: true }).selectOption('automatic');
  await expect(page.getByText('Availability updated.')).toBeVisible();
  await page.goto('/#dashboard');
  await expect(page.getByText('No announcements yet.')).toBeVisible();
});

test('signup offers Discord and starts the provider PKCE flow', async ({ page }) => {
  let authorize: URL | undefined;
  await page.addInitScript(() => sessionStorage.setItem('crashout.oauth.return', '/oauth/consent?authorization_id=stale'));
  await page.route('**/auth/v1/authorize?**', route => {
    authorize = new URL(route.request().url());
    return route.fulfill({ body: 'Provider redirect fixture' });
  });
  await page.goto('/hangout');
  await page.getByRole('main').getByRole('button', { name: 'Create an account', exact: true }).click();
  const dialog = page.getByRole('main');
  await expect(dialog.getByText('Telegram sign-in is pending setup.')).toBeVisible();
  await expect(dialog.locator('input')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Continue with Discord' }).click();
  await expect.poll(() => authorize?.searchParams.get('provider')).toBe('discord');
  expect(authorize?.searchParams.get('code_challenge_method')?.toLowerCase()).toBe('s256');
  expect(authorize?.searchParams.get('code_challenge')).toBeTruthy();
  expect(authorize?.searchParams.get('redirect_to')).toBe('http://127.0.0.1:5173/');
});

test('destination consent carries a fresh return through provider sign-in', async ({ page }) => {
  let authorize: URL | undefined;
  await page.route('**/auth/v1/authorize?**', route => {
    authorize = new URL(route.request().url());
    return route.fulfill({ body: 'Provider redirect fixture' });
  });
  await page.goto('/oauth/consent');
  await expect(page.locator('.co-atmosphere')).toHaveAttribute('data-scene', 'signin');
  await expect(page.locator('.oauth-consent-page')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.goto('/oauth/consent?authorization_id=guest-list-request');
  await expect(page).toHaveURL(/\/login\?oauth=signin$/);
  await expect(page.getByRole('heading', { name: 'Sign in to CRASHØUT' })).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Continue with Discord' }).click();
  await expect.poll(() => authorize?.searchParams.get('redirect_to'))
    .toBe('http://127.0.0.1:5173/oauth/consent?authorization_id=guest-list-request');
});
