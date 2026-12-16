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
  const target = 'https://arcade.example.test/';
  const { error: seedError } = await service.from('destination_integrations')
    .update({ integration_state: 'ready', enabled: true, launch_url: target })
    .eq('game_key', 'shyst');
  expect(seedError).toBeNull();
  await page.route(target, route => route.fulfill({ body: 'Test destination' }));

  const userId = await seedNetworkSession(page, 'Network QA');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hangout');
  await expect(page.getByRole('heading', { name: 'Afterhours' })).toBeVisible();
  const menu = page.getByRole('button', { name: 'Open navigation' });
  await menu.click();
  const close = page.getByRole('button', { name: 'Close navigation' });
  await expect(close).toBeFocused();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await close.press('Escape');
  await expect(menu).toBeFocused();
  await page.getByRole('link', { name: 'Community bulletin' }).click();
  await expect(page.getByRole('heading', { name: 'Network QA' })).toBeVisible();
  await expect(page.locator('.hub-player-id')).toHaveText(/PLAYER ID\s+[A-Z0-9]{6}/);
  await expect(page.locator('.compact-cards h3')).toHaveText(['Guest Łist','Shyst','Pokeя','Killeя Amøng Us']);

  await page.goto('/#admin');
  await expect(page.getByText('Staff access is required.')).toBeVisible();
  await page.goto('/#destinations');
  await expect(page.locator('.destination-card h2')).toHaveText(['Guest Łist','Shyst','Pokeя','Killeя Amøng Us']);
  const poker = page.locator('.destination-card').filter({hasText:'Pokeя'});
  const guestList = page.locator('.destination-card').filter({hasText:'Guest Łist'});
  await expect(poker.getByText('Sign in with CrashØut Network', {exact:true})).toBeVisible();
  await expect(guestList.getByText('Network sign-in pending', {exact:true})).toBeVisible();
  const development = page.locator('.destination-card').filter({hasText:'Killeя Amøng Us'});
  await expect(development.getByText(/In development/)).toBeVisible();
  await expect(development.getByText('Sign in with CrashØut Network', {exact:true})).toBeVisible();
  await expect(development.getByRole('link', { name: 'Enter Killeя Amøng Us' }))
    .toHaveAttribute('href', 'https://killer-among-us.afterdarklabs.workers.dev');
  await expect(page.getByRole('link', { name: 'Enter Pokeя' }))
    .toHaveAttribute('href','https://blackglass-poker-remaster.afterdarklabs.workers.dev');
  await page.getByRole('link', { name: 'Enter Shyst' }).click();
  await expect(page).toHaveURL(target);
  await page.goto('/#dashboard');
  await expect(page.locator('.hub-stats dd').first()).toHaveText('1');
  await expect(page.getByText('Recently visited')).toBeVisible();
  await expect(page.locator('.hub-resume')).toContainText('Shyst');

  const { error: roleError } = await service.from('user_roles').update({ role: 'admin' }).eq('user_id', userId);
  expect(roleError).toBeNull();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#admin');
  const availability = page.getByRole('combobox', { name: 'Availability for Shyst', exact: true });
  await availability.selectOption('maintenance');
  await expect(page.getByText('Availability updated.')).toBeVisible();
  const title = `Network notice ${userId.slice(0, 8)}`;
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Message', { exact: true }).fill('The arcade is undergoing scheduled maintenance.');
  await page.getByRole('button', { name: 'Publish announcement' }).click();
  await expect(page.getByRole('button', { name: `Withdraw ${title}` })).toBeVisible();

  await page.goto('/#dashboard');
  await expect(page.locator('.hub-news').getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Enter Shyst' })).toHaveCount(0);
  await page.goto('/#admin');
  await page.getByRole('button', { name: `Withdraw ${title}` }).click();
  await expect(page.getByText('Announcement withdrawn.')).toBeVisible();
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
  await page.getByRole('main').getByRole('button', { name: 'Sign up', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Join the network' });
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
  await page.goto('/oauth/consent?authorization_id=guest-list-request');
  await expect(page).toHaveURL(/\/login\?oauth=signin$/);
  await expect(page.getByRole('heading', { name: 'Sign in to CRASHØUT' })).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Continue with Discord' }).click();
  await expect.poll(() => authorize?.searchParams.get('redirect_to'))
    .toBe('http://127.0.0.1:5173/oauth/consent?authorization_id=guest-list-request');
});
