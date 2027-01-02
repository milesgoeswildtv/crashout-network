import { expect, test } from '@playwright/test';

const invite = 'https://foldedpoker.com/#/tournament/EVNT03';

test('a tournament draft stays editable and publishes a safe join link to the Network Feed', async ({ page }) => {
  const api = process.env.VITE_SUPABASE_URL;
  if (!api || new URL(api).hostname !== '127.0.0.1') throw new Error('Use a local Supabase URL for this fixture.');
  const user = { id: '2b725ec6-aa90-4df0-8c81-22d7156c69a0', aud: 'authenticated', user_metadata: {}, app_metadata: {}, created_at: new Date().toISOString() };
  await page.addInitScript(({ user, host }) => {
    localStorage.setItem(`sb-${host}-auth-token`, JSON.stringify({
      access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 1800, user,
    }));
  }, { user, host: new URL(api).hostname.split('.')[0] });
  let published: Record<string, string> | undefined;
  await page.route(`${api}/**`, route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/v1/user') return route.fulfill({ json: user });
    if (path === '/rest/v1/rpc/publish_feed_entry_v1') {
      published = route.request().postDataJSON();
      return route.fulfill({ json: {} });
    }
    if (path === '/rest/v1/rpc/read_network_feed_v1') return route.fulfill({ json: {
      items: published ? [{
        id: '32bbcede-c921-4ac4-a012-1a7c8b852991', body: published.p_body, audience: 'network',
        author: { name: 'Fixture Host', username: 'fixturehost' }, created_at: user.created_at,
        mine: true, reacted: false, reaction_count: 0, reply_count: 0,
      }] : [], has_more: false,
    } });
    return route.fulfill({ json: [] });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/afterhours?tournament=EVNT03');
  const composer = page.getByLabel('Write a post');
  await expect(composer).toHaveValue(`Join my FØLDED tournament!\n\n${invite}`);
  expect(published).toBeUndefined();
  const body = `Free launch giveaway tonight.\n\n${invite} https://foldedpoker.com/#/tournament/EVNT04?token=private https://foldedpoker.com.example.org/#/tournament/EVNT05`;
  await composer.fill(body);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page).toHaveURL(/\/afterhours$/);
  const link = page.getByRole('link', { name: /Join FØLDED tournament/ });
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute('href', invite);
  expect(published).toMatchObject({ p_body: body, p_audience: 'network' });
  await expect(composer).toBeEmpty();
});

test('a signed-out Feed draft is carried through the sign-in route', async ({ page }) => {
  await page.goto('/afterhours?tournament=EVNT03');
  await expect(page.getByRole('heading', { name: 'Sign in to CRASHØUT' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('next')).toBe('/afterhours?tournament=EVNT03');
});
