import { expect, test, type Page } from '@playwright/test';

test.use({ launchOptions: { executablePath: process.env.ASSET08_CHROMIUM } });

const id = 'ab080000-0000-4000-8000-000000000001';
const postId = 'ab080000-0000-4000-8000-000000000002';
const eventId = 'ab080000-0000-4000-8000-000000000003';
const gameNames = ['Guest Łist', 'Shyst', 'Pokeя', 'Killeя Amøng Us'];
const gameSlugs = ['guest-list', 'shyst', 'poker', 'killer-among-us'];
const people = ['Vale', 'Nova', 'Rook', 'Echo', 'Iris'].map((display_name, index) => ({
  id: 'ab080000-0000-4000-8000-00000000001' + index,
  player_id: 'TEST0' + index, username: display_name.toLowerCase(), display_name, avatar_url: null,
}));
const launcher = 'https://game.asset08.example.test/';

async function mockNetwork(page: Page, signedIn: boolean) {
  const url = process.env.VITE_SUPABASE_URL;
  if (!url || new URL(url).hostname !== '127.0.0.1') throw new Error('Asset 08 QA requires a local fixture API URL.');
  const now = Date.now();
  const startsAt = new Date(now + 3_600_000).toISOString();
  const endsAt = new Date(now + 7_200_000).toISOString();
  const created_at = new Date(now - 7_200_000).toISOString();
  const profile = { id, username: 'fixture_player', display_name: 'Test Player', player_id: 'TEST08', avatar_url: null, created_at };
  const event = { id: eventId, kind: 'tournament', title: 'Afterhours arcade bracket', description: 'An event fixture.',
    starts_at: startsAt, ends_at: endsAt, join_url: null, recap_post_id: null, cancelled_at: null };
  const items = [
    'Anyone up for a few rounds before the bracket?',
    'I finally tried the playtest. That last round was chaos.',
    'Good night to stay in and get a few games in.',
    'I’ll be in The Ø after the next set.',
    'One more match. Famous last words.',
  ].map((body, index) => ({
    id: index === 0 ? postId : 'ab080000-0000-4000-8000-00000000002' + index,
    body, audience: 'network', created_at, edited_at: null, mine: false,
    author: { username: people[index].username, name: people[index].display_name, avatar: null },
    reaction_count: index + 1, reply_count: 0, reacted: false,
  }));
  const published: { body: string; audience: string }[] = [];
  const launched: string[] = [];
  let lockedIn = false;

  if (signedIn) {
    const exp = Math.floor(now / 1000) + 3600;
    const encode = (obj: object) => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const access_token = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: id, aud: 'authenticated', exp }) + '.fixture';
    await page.addInitScript(({ key, session }) => localStorage.setItem(key, JSON.stringify(session)), {
      key: 'sb-127-auth-token',
      session: { access_token, refresh_token: 'fixture', token_type: 'bearer', expires_at: exp,
        user: { id, aud: 'authenticated', user_metadata: {}, app_metadata: { provider: 'discord' }, created_at } },
    });
  }

  await page.route(url + '/**', async route => {
    const req = route.request();
    const endpoint = new URL(req.url());
    const args = req.headers()['content-type']?.includes('application/json') ? req.postDataJSON() : null;
    const name = endpoint.pathname.split('/').at(-1);
    const json = (data: unknown) => route.fulfill({ json: data });
    switch (name) {
      case 'profiles': return json(endpoint.searchParams.get('id')?.startsWith('in.') ? people : profile);
      case 'friendships': return json(people.map(person => ({ requester: id, addressee: person.id })));
      case 'user_roles': return json({ role: 'player' });
      case 'notifications': return req.method() === 'HEAD'
        ? route.fulfill({ status: 200, headers: { 'content-range': '*/0' } }) : json([]);
      case 'network_events':
        return json(endpoint.searchParams.has('id') ? event : endpoint.searchParams.get('ends_at')?.startsWith('gt.') ? [event] : []);
      case 'network_event_rsvps':
        if (req.method() === 'POST' || req.method() === 'DELETE') {
          lockedIn = req.method() === 'POST';
          return route.fulfill({ status: 204 });
        }
        return json(lockedIn ? [{ event }] : []);
      case 'network_destination_catalog_v1':
        return json(gameNames.map((game, index) => ({
          name: game, slug: gameSlugs[index], description: 'A signed-in Network destination.',
          availability: 'available', category: ['Fighting', 'Arcade', 'Poker', 'Survival'][index],
          website_network_sign_in: true, launch_url: launcher, game_key: gameSlugs[index],
        })));
      case 'launch_network_destination_v1':
        launched.push(args.p_slug);
        return json(launcher);
      case 'read_network_feed_v1':
        return json(args?.p_post_id
          ? { post: items.find(item => item.id === args.p_post_id), items: [], has_more: false }
          : { post: null, items: items.filter(item => item.audience === (args?.p_view ?? 'network')), has_more: false });
      case 'publish_feed_entry_v1':
        published.push({ body: args.p_body, audience: args.p_audience });
        items.unshift({ id: 'ab080000-0000-4000-8000-000000000030', body: args.p_body, audience: args.p_audience,
          created_at, edited_at: null, mine: true, author: { username: profile.username, name: profile.display_name, avatar: null },
          reaction_count: 0, reply_count: 0, reacted: false });
        return json(items[0].id);
      case 'set_feed_reaction_v1': {
        const entry = items.find(item => item.id === args.p_post_id);
        if (entry) {
          entry.reacted = args.p_active;
          entry.reaction_count += args.p_active ? 1 : -1;
        }
        return route.fulfill({ status: 204 });
      }
      default: return json([]);
    }
  });
  await page.route(launcher, route => route.fulfill({ body: 'Launch fixture' }));
  return { published, launched };
}

async function ready(page: Page) {
  await page.locator('.a08-brand .cn-base').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(image => image.loading !== 'lazy').map(image => image.decode()));
  });
}

test('renders the supplied artwork in the social room and arena across viewports', async ({ page }, info) => {
  await mockNetwork(page, true);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const [width, height] of [[1440, 1000], [390, 844], [320, 812]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await ready(page);
    await expect(page.getByRole('heading', { name: 'Afterhours' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your circle' })).toBeVisible();
    await expect(page.getByRole('main').getByText('Anyone up for a few rounds before the bracket?')).toBeVisible();
    expect(await page.locator('.cn-wordmark .cn-layer').count()).toBe(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(`hangout-fixture-${width}.png`), fullPage: true });
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'The Ø' }).click();
    await expect(page.locator('.hub-directory .destination-card h2')).toHaveText(gameNames);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(`arena-fixture-${width}.png`), fullPage: true });
  }
  expect(errors).toEqual([]);
});

test('uses existing private posting, reactions, thread, itinerary and launch actions', async ({ page }) => {
  const api = await mockNetwork(page, true);
  await page.goto('/asset-08');
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'React', exact: true }).first().click();
  await expect(main.getByRole('button', { name: 'Remove reaction', exact: true })).toBeVisible();
  await main.getByRole('link', { name: '0 replies' }).first().click();
  await expect(page).toHaveURL(new RegExp('/asset-08#feed/post/' + postId));
  await expect(main.getByLabel('Write a reply')).toBeVisible();
  await page.getByRole('navigation', { name: 'Rooms', exact: true }).getByRole('link', { name: 'The lounge' }).click();
  await expect(main.getByText('Friends only', { exact: true })).toBeVisible();
  await main.getByRole('textbox', { name: 'Write a post' }).fill('Friends-only preview post');
  await main.getByRole('textbox', { name: 'Write a post' }).press('Enter');
  await expect(main.getByText('Friends-only preview post')).toBeVisible();
  expect(api.published).toEqual([{ body: 'Friends-only preview post', audience: 'friends' }]);
  const rail = page.locator('.a08-rail');
  await rail.getByRole('link', { name: /Afterhours arcade bracket/ }).click();
  await main.getByRole('button', { name: 'Lock in', exact: true }).click();
  await expect(main.getByText('Added to My Lock-In’s.')).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'The hangout' }).click();
  await rail.getByRole('button', { name: 'My Lock-In’s', exact: true }).click();
  await expect(rail.locator('.itinerary-layer').getByRole('link', { name: /Afterhours arcade bracket/ })).toBeVisible();
  await expect(rail.getByRole('heading', { name: 'CrashØut FM' })).toBeVisible();
  await page.goto('/asset-08#admin');
  await expect(main.getByText('Staff access is required.')).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'The Ø' }).click();
  await main.getByRole('link', { name: 'Enter Guest Łist' }).click();
  await expect(page).toHaveURL(launcher);
  expect(api.launched).toEqual(['guest-list']);
});

test('shares release preferences between routes and starts the regular auth flow', async ({ page }, info) => {
  await mockNetwork(page, false);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/asset-08');
  await ready(page);
  await expect(page.getByRole('main').getByText('Sign in to read and post in Afterhours.')).toBeVisible();
  await page.screenshot({ path: info.outputPath('hangout-guest-390.png'), fullPage: true });
  await page.getByRole('main').getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Continue with Discord' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Effects on' }).click();
  await expect(page.getByRole('button', { name: 'Effects off' })).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(page.locator('.cn-wordmark')).toHaveAttribute('data-motion', 'off');
  await expect(page.locator('.a08-mast-tube')).toBeHidden();
  await expect(page.locator('.cn-base')).toBeVisible();
  await page.getByRole('button', { name: 'Effects off' }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await page.locator('.cn-o').evaluate(node => getComputedStyle(node).animationName)).toBe('none');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Afterhours' })).toBeVisible();
  await expect(page.locator('.cn-wordmark')).toHaveAttribute('data-motion', 'on');
  await expect(page.getByText('DEV PREVIEW', { exact: true })).toHaveCount(0);
  let authorization: URL | undefined;
  await page.route('**/auth/v1/authorize?**', route => {
    authorization = new URL(route.request().url());
    return route.fulfill({ body: 'OAuth provider fixture' });
  });
  await page.getByRole('main').getByRole('button', { name: 'Sign up', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Join the network' });
  await expect(dialog.locator('input')).toHaveCount(0);
  if (process.env.VITE_TELEGRAM_AUTH_ENABLED === 'true') {
    await expect(dialog.getByRole('button', { name: 'Continue with Telegram' })).toBeVisible();
  }
  await dialog.getByRole('button', { name: 'Continue with Discord' }).click();
  await expect.poll(() => authorization?.searchParams.get('provider')).toBe('discord');
  expect(authorization?.searchParams.get('code_challenge_method')?.toLowerCase()).toBe('s256');
  expect(authorization?.searchParams.get('redirect_to')).toBe('http://127.0.0.1:5173/');
});
