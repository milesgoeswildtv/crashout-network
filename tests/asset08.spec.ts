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

async function mockNetwork(page: Page, signedIn: boolean, motionFixture: {
  challenge?: boolean; catalogReady?: Promise<void>;
} = {}) {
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
  let challengeStatus = 'pending';
  let sendNotification: (title: string) => void = () => { throw new Error('Notification channel is not connected.'); };
  let subscribed = false;
  const unread: { id: string; title: string; created_at: string }[] = [];
  if (motionFixture.challenge) {
    await page.routeWebSocket(url.replace(/^http/, 'ws') + '/**', socket => {
      socket.onMessage(raw => {
        if (typeof raw !== 'string') return;
        const [join, ref, topic, event, payload] = JSON.parse(raw);
        if (event === 'phx_join' && topic.includes('crashout-unread')) {
          socket.send(JSON.stringify([join, ref, topic, 'phx_reply', {
            status: 'ok', response: { postgres_changes: payload.config.postgres_changes.map(
              (filter: Record<string, string>) => ({ id: 8, ...filter }),
            ) },
          }]));
          subscribed = true;
          sendNotification = (title: string) => socket.send(JSON.stringify([join, null, topic, 'postgres_changes', {
            ids: [8], data: { type: 'INSERT', schema: 'public', table: 'notifications', commit_timestamp: created_at,
              columns: [], record: { id: 'ab080000-0000-4000-8000-000000000012', user_id: id, title },
            },
          }]));
        } else if (event === 'heartbeat' || event === 'phx_leave') {
          socket.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
        }
      });
    });
  }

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
      case 'notifications':
        return route.fulfill({ json: unread, headers: { 'content-range': '*/' + unread.length } });
      case 'network_events':
        return json(endpoint.searchParams.has('id') ? event : endpoint.searchParams.get('ends_at')?.startsWith('gt.') ? [event] : []);
      case 'network_event_rsvps':
        if (req.method() === 'POST' || req.method() === 'DELETE') {
          lockedIn = req.method() === 'POST';
          return route.fulfill({ status: 204 });
        }
        return json(lockedIn ? [{ event }] : []);
      case 'network_destination_catalog_v1':
        await motionFixture.catalogReady;
        return json(gameNames.map((game, index) => ({
          name: game, slug: gameSlugs[index], description: 'A signed-in Network destination.',
          availability: 'available', category: ['Fighting', 'Arcade', 'Poker', 'Survival'][index],
          website_network_sign_in: true, launch_url: launcher, game_key: gameSlugs[index],
        })));
      case 'read_network_challenges_v1':
        return json(motionFixture.challenge ? [{
          id: 'ab080000-0000-4000-8000-000000000040', status: challengeStatus, incoming: true,
          player_name: 'Vale', destination_name: 'Guest Łist', destination_slug: 'guest-list', launch_url: launcher,
          message: 'Meet me in The Ø.', created_at,
        }] : []);
      case 'respond_network_challenge_v1':
        challengeStatus = args.p_accept ? 'accepted' : 'declined';
        return json(challengeStatus);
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
          created_at: new Date().toISOString(), edited_at: null, mine: true, author: { username: profile.username, name: profile.display_name, avatar: null },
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
  return { published, launched, subscribed: () => subscribed, notify: (title: string) => sendNotification(title),
    refreshNotification: (title: string) => unread.unshift({ id: 'ab080000-0000-4000-8000-000000000013', title,
      created_at: new Date().toISOString() }),
  };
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

test('uses real application transitions and event handlers for motion cues', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  let loadCatalog!: () => void;
  const catalogReady = new Promise<void>(resolve => { loadCatalog = resolve; });
  const api = await mockNetwork(page, true, { challenge: true, catalogReady });
  await page.addInitScript(() => {
    const observed = new Set<string>();
    Object.defineProperty(window, 'observedMotionCues', { value: observed });
    new MutationObserver(mutations => {
      for (const mutation of mutations) {
        const target = mutation.target as HTMLElement;
        if (!target.matches('.vfx-root')) continue;
        if (mutation.oldValue) observed.add(mutation.oldValue);
        const next = target.getAttribute(mutation.attributeName!);
        if (next) observed.add(next);
      }
    }).observe(document, { attributes: true, attributeOldValue: true, subtree: true,
      attributeFilter: ['data-vfx-effect', 'data-vfx-sequence'] });
  });
  const observed = (cue: string) => page.evaluate(cue =>
    (window as typeof window & { observedMotionCues: Set<string> }).observedMotionCues.has(cue), cue);
  await page.goto('/');
  const root = page.locator('.vfx-root');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect.poll(() => observed('callout-incoming')).toBe(true);
  await expect.poll(() => observed('ignition')).toBe(true);
  await expect(page.locator('.cn-o')).toBeVisible();
  await expect(root).not.toHaveAttribute('data-vfx-sequence', 'ignition');
  await expect.poll(api.subscribed).toBeTruthy();
  api.notify('New game challenge');
  const inbox = page.locator('.a08-inbox [data-vfx-part="inbox"]');
  await expect(inbox).toHaveAttribute('data-tone', 'green');
  await expect(inbox).toHaveCount(0);
  api.refreshNotification('New reply to your post');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(inbox).toHaveAttribute('data-tone', 'violet');

  const composer = page.getByRole('main').getByRole('textbox', { name: 'Write a post' });
  await composer.fill('A verified feed update');
  await composer.press('Enter');
  await expect(page.getByRole('main').getByText('A verified feed update')).toBeVisible();
  await expect(root).toHaveAttribute('data-vfx-effect', 'community-activity');

  await page.getByRole('navigation', { name: 'Rooms', exact: true }).getByRole('link', { name: 'Call Øuts' }).click();
  const challenge = page.locator('.challenge-card').filter({ hasText: 'Vale challenged you' });
  await challenge.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(challenge.getByRole('status')).toHaveText('Accepted');
  await expect(root).toHaveAttribute('data-vfx-effect', 'callout-accepted');
  await page.screenshot({ path: info.outputPath('callout-accepted.png') });

  await nav.getByRole('link', { name: 'The Ø' }).click();
  await expect(page.getByText('Loading games…')).toBeVisible();
  await expect(root).not.toHaveAttribute('data-vfx-sequence', 'enter-arena');
  loadCatalog();
  await expect(root).toHaveAttribute('data-vfx-sequence', 'enter-arena');
  await page.screenshot({ path: info.outputPath('the-o-ignition-desktop.png') });
  await nav.getByRole('link', { name: 'The hangout' }).click();
  await expect(root).toHaveAttribute('data-vfx-sequence', 'return-network');
  await page.reload();
  await expect(root).not.toHaveAttribute('data-vfx-sequence', 'ignition');
  expect(await page.evaluate(() => sessionStorage.getItem('crashout.vfx.ignited'))).toBe('1');
});

test('motion controls survive a reload and honor keyboard, touch, reduced motion and visibility', async ({ browser }, info) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await mockNetwork(page, false);
    await page.goto('http://127.0.0.1:5173/');
    const root = page.locator('.vfx-root');
    const open = page.getByRole('button', { name: 'Motion settings' });
    const settings = page.getByRole('dialog', { name: 'Motion settings' });
    await open.tap();
    await expect(settings).toBeVisible();
    await expect(settings.getByRole('checkbox', { name: 'Environmental audio' })).toBeDisabled();
    for (const profile of ['residual', 'alive', 'dead', 'overload']) {
      await settings.getByLabel('Intensity').selectOption(profile);
      await expect(root).toHaveAttribute('data-vfx-profile', profile);
    }
    await settings.getByRole('checkbox', { name: 'Local-time atmosphere' }).uncheck();
    await expect(root).toHaveAttribute('data-vfx-atmosphere', 'fixed');
    await settings.getByRole('checkbox', { name: 'Cinematic sequences' }).uncheck();
    await page.screenshot({ path: info.outputPath('motion-settings-mobile.png') });
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await page.reload();
    await expect(root).toHaveAttribute('data-vfx-profile', 'overload');
    await expect(root).toHaveAttribute('data-vfx-atmosphere', 'fixed');
    const arena = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'The Ø' });
    await arena.tap();
    await expect(root).toHaveAttribute('data-vfx-zone', 'arena');
    await expect(root).not.toHaveAttribute('data-vfx-sequence', 'enter-arena');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(root).toHaveAttribute('data-vfx-state', 'static');
    await expect(root).toHaveAttribute('data-vfx-active', '0');
    await expect(page.locator('.vfx-feedback, .vfx-custom-layer')).toHaveCount(0);
    await page.evaluate(() => {
      Reflect.deleteProperty(document, 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(root).toHaveAttribute('data-vfx-state', 'running');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(root).toHaveAttribute('data-vfx-state', 'static');
    await expect(root).toHaveAttribute('data-vfx-active', '0');
    await open.tap();
    await expect(settings.getByRole('status')).toContainText('Reduced motion is enabled');
    await settings.getByLabel('Intensity').selectOption('dead');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(root).toHaveAttribute('data-vfx-state', 'static');
    await expect(root).toHaveAttribute('data-vfx-profile', 'dead');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  } finally {
    await page.close();
  }
});

test('local-time profiles and future asset playback have bounded fallbacks and cleanup', async ({ page }) => {
  await mockNetwork(page, false);
  await page.goto('/');
  await page.locator('.vfx-root').waitFor();
  await page.route('**/test-motion-frame.png', route => route.fulfill({ contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTWsAAAAASUVORK5CYII=', 'base64') }));
  const result = await page.evaluate(async () => {
    // Import the implementation from Vite so the test can install an isolated engine and asset clock.
    const base = new URL('/src/motion/', location.href).href;
    const { MotionEngine } = await import(base + 'engine.ts');
    const { localAtmosphere, defaults } = await import(base + 'config.ts');
    const { playAsset } = await import(base + 'playback.ts');
    const root = document.createElement('div');
    document.body.append(root);
    const engine = new MotionEngine({}, () => .5);
    engine.configure({ ...defaults, switches: { cinematics: false } }, false);
    const disconnect = engine.connect(root);
    const missing = await new Promise(resolve => engine.playCustom('tube-rupture', resolve));
    const artwork = (document.querySelector('.cn-base') as HTMLImageElement).src;
    const fallback = await new Promise(resolve => playAsset(engine, 'fixture-fallback', root, {
      source: { format: 'webp', src: '/missing-vfx.webp' },
      fallback: artwork, duration: 180, opacity: .5, speed: 1.5,
    }, resolve));
    const completed = await new Promise(resolve => playAsset(engine, 'fixture-sequence', root, {
      source: { format: 'png-sequence', frames: ['/test-motion-frame.png', '/test-motion-frame.png'], fps: 10 },
      duration: 200, speed: 2,
    }, resolve));
    let cancelled;
    const cancel = playAsset(engine, 'fixture-cancel', root, {
      source: { format: 'webp', src: '/missing-vfx.webp' }, fallback: artwork, duration: 1500,
    }, result => { cancelled = result; });
    cancel();
    let scheduled = false;
    engine.schedule('cleanup-fixture', 140, () => { scheduled = true; });
    disconnect();
    await new Promise(resolve => window.setTimeout(resolve, 220));
    const overlays = root.children.length;
    root.remove();
    return { missing, fallback, completed, cancelled, overlays, scheduled,
      periods: [0, 5, 6, 17, 18, 23].map(localAtmosphere) };
  });
  expect(result).toEqual({ missing: 'unavailable', fallback: 'fallback', completed: 'completed', cancelled: 'cancelled',
    overlays: 0, scheduled: false, periods: ['afterhours', 'afterhours', 'daylight', 'daylight', 'evening', 'evening'] });
});
