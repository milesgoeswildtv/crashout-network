import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

test('registers, signs in, records a launch, and enforces administration', async ({ page }) => {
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

  const profileRequests: string[] = [];
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (path.endsWith('/rest/v1/profiles') || path.endsWith('/rest/v1/user_roles')) {
      profileRequests.push(`${response.status()} ${path}`);
    }
  });
  const suffix = randomUUID().slice(0, 8);
  const email = `network_${suffix}@example.com`;
  const password = `PlayerQA_${suffix}!`;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('main').getByRole('button', { name: 'Create account' }).click();
  const auth = page.getByRole('dialog');
  await auth.getByLabel('DISPLAY NAME').fill('Network QA');
  await auth.getByLabel('USERNAME').fill(`network_${suffix}`);
  await auth.getByLabel('EMAIL ADDRESS').fill(email);
  await auth.getByLabel('PASSWORD', { exact: true }).fill(password);
  const [signup] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/auth/v1/signup')),
    auth.getByRole('button', { name: 'CREATE PLAYER ACCOUNT' }).click(),
  ]);
  const signupResult = await signup.json();
  expect(signup.ok(), `Registration failed: ${signupResult.error_code ?? 'unknown'} ${signupResult.msg ?? ''}`).toBe(true);
  expect(Boolean(signupResult.access_token), 'Local signup must return a session').toBe(true);
  try {
    await expect(page.getByRole('heading', { name: 'Network QA' })).toBeVisible({ timeout: 10000 });
  } catch (error) {
    const claims = JSON.parse(Buffer.from(signupResult.access_token.split('.')[1], 'base64url').toString());
    console.error('Session claim shape:', { audience: claims.aud, role: claims.role, clientBound: Boolean(claims.client_id) });
    console.error('Profile requests:', profileRequests);
    console.error('Rendered dashboard:', await page.getByRole('main').innerText());
    const alerts = await page.getByRole('alert').allTextContents();
    console.error('Rendered alerts:', alerts);
    throw error;
  }
  await expect(page.locator('.hub-player-id')).toHaveText(/PLAYER ID\s+[A-Z0-9]{6}/);

  await page.goto('/#admin');
  await expect(page.getByText('Staff access is required.')).toBeVisible();
  await page.goto('/#destinations');
  await expect(page.getByRole('heading', { name: 'CRASHØUT GUEST ŁIST' })).toBeVisible();
  await page.getByRole('link', { name: 'Enter SHYST' }).click();
  await expect(page).toHaveURL(target);
  await page.goto('/');
  await expect(page.locator('.hub-stats dd').first()).toHaveText('1');
  await expect(page.getByText('Recently visited')).toBeVisible();

  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await auth.getByLabel('EMAIL ADDRESS').fill(email);
  await auth.getByLabel('PASSWORD', { exact: true }).fill(password);
  await auth.getByRole('button', { name: 'SIGN IN', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Network QA' })).toBeVisible({ timeout: 10000 });

  const { data: profile, error: profileError } = await service.from('profiles').select('id')
    .eq('username', `network_${suffix}`).single();
  expect(profileError).toBeNull();
  const { error: roleError } = await service.from('user_roles').update({ role: 'admin' }).eq('user_id', profile!.id);
  expect(roleError).toBeNull();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#admin');
  const availability = page.getByRole('combobox', { name: 'Availability for SHYST', exact: true });
  await availability.selectOption('maintenance');
  await expect(page.getByText('Availability updated.')).toBeVisible();
  const title = `Network notice ${suffix}`;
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
