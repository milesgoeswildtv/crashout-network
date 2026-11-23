import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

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

  const userId = randomUUID();
  const username = `network_${userId.slice(0, 8)}`;
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) throw new Error('The local Supabase JWT secret is required for the browser fixture.');
  const seedUser = `insert into auth.users(id, raw_app_meta_data, raw_user_meta_data)
    values ('${userId}', '{"provider":"discord","providers":["discord"]}',
    '{"username":"${username}","display_name":"Network QA"}');`;
  execFileSync('docker', ['exec', 'supabase_db_crashout-network', 'psql', '-X', '-v', 'ON_ERROR_STOP=1',
    '-U', 'postgres', '-d', 'postgres', '-c', seedUser]);

  const expires = Math.floor(Date.now() / 1000) + 1800;
  const appMetadata = { provider: 'discord', providers: ['discord'] };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = encode({ sub: userId, role: 'authenticated', aud: 'authenticated', exp: expires, app_metadata: appMetadata });
  const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${payload}`;
  const signed = `${unsigned}.${createHmac('sha256', jwtSecret).update(unsigned).digest('base64url')}`;
  await page.addInitScript(({ session, storageKey }) => {
    if (location.hostname === '127.0.0.1') localStorage.setItem(storageKey, JSON.stringify(session));
  }, {
    storageKey: `sb-${new URL(url).hostname.split('.')[0]}-auth-token`,
    session: {
      access_token: signed, refresh_token: 'fixture-refresh-token', token_type: 'bearer',
      expires_at: expires, expires_in: 1800,
      user: { id: userId, aud: 'authenticated', app_metadata: appMetadata, user_metadata: {}, created_at: new Date().toISOString() },
    },
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Network QA' })).toBeVisible();
  await expect(page.locator('.hub-player-id')).toHaveText(/PLAYER ID\s+[A-Z0-9]{6}/);

  await page.goto('/#admin');
  await expect(page.getByText('Staff access is required.')).toBeVisible();
  await page.goto('/#destinations');
  await expect(page.getByRole('heading', { name: 'Guest Łist' })).toBeVisible();
  await page.getByRole('link', { name: 'Enter SHYST' }).click();
  await expect(page).toHaveURL(target);
  await page.goto('/');
  await expect(page.locator('.hub-stats dd').first()).toHaveText('1');
  await expect(page.getByText('Recently visited')).toBeVisible();

  const { error: roleError } = await service.from('user_roles').update({ role: 'admin' }).eq('user_id', userId);
  expect(roleError).toBeNull();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#admin');
  const availability = page.getByRole('combobox', { name: 'Availability for SHYST', exact: true });
  await availability.selectOption('maintenance');
  await expect(page.getByText('Availability updated.')).toBeVisible();
  const title = `Network notice ${userId.slice(0, 8)}`;
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Message', { exact: true }).fill('The arcade is undergoing scheduled maintenance.');
  await page.getByRole('button', { name: 'Publish announcement' }).click();
  await expect(page.getByRole('button', { name: `Withdraw ${title}` })).toBeVisible();

  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Enter SHYST' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Admin', exact: true }).click();
  await page.getByRole('button', { name: `Withdraw ${title}` }).click();
  await expect(page.getByText('Announcement withdrawn.')).toBeVisible();
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByText('No announcements have been published.')).toBeVisible();
});

test('signup offers Discord and starts the provider PKCE flow', async ({ page }) => {
  let authorize: URL | undefined;
  await page.addInitScript(() => sessionStorage.setItem('crashout.oauth.return', '/oauth/consent?authorization_id=stale'));
  await page.route('**/auth/v1/authorize?**', route => {
    authorize = new URL(route.request().url());
    return route.fulfill({ body: 'Provider redirect fixture' });
  });
  await page.goto('/');
  await page.getByRole('main').getByRole('button', { name: 'Create account' }).click();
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
  await page.getByRole('dialog', { name: 'Sign in to CRASHØUT' })
    .getByRole('button', { name: 'Continue with Discord' }).click();
  await expect.poll(() => authorize?.searchParams.get('redirect_to'))
    .toBe('http://127.0.0.1:5173/oauth/consent?authorization_id=guest-list-request');
});
