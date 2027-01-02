import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { mockCompanionPlayback } from './helpers/companionPlayback';
import { catalogFixture } from './helpers/gameCatalog';
import type { Cosmetic } from '../src/degen/domain';

test.use({ launchOptions: { executablePath: process.env.ASSET08_CHROMIUM } });

const id = 'ab080000-0000-4000-8000-000000000001';
const postId = 'ab080000-0000-4000-8000-000000000002';
const eventId = 'ab080000-0000-4000-8000-000000000003';
const gameNames = catalogFixture.map(game => game.name);
const people = ['Vale', 'Nova', 'Rook', 'Echo', 'Iris'].map((display_name, index) => ({
  id: 'ab080000-0000-4000-8000-00000000001' + index,
  player_id: 'TEST0' + index, username: display_name.toLowerCase(), display_name, avatar_url: null,
}));
const launcher = 'https://game.asset08.example.test/';

async function mockNetwork(page: Page, signedIn: boolean, motionFixture: {
  challenge?: boolean; catalogReady?: Promise<void>; recentSignup?: boolean; oauth?: boolean;
} = {}) {
  const url = process.env.VITE_SUPABASE_URL;
  if (!url || new URL(url).hostname !== '127.0.0.1') throw new Error('Asset 08 QA requires a local fixture API URL.');
  const now = Date.now();
  const startsAt = new Date(now + 3_600_000).toISOString();
  const endsAt = new Date(now + 7_200_000).toISOString();
  const created_at = new Date(now - 7_200_000).toISOString();
  const profile = { id, username: 'fixture_player', display_name: 'Test Player', player_id: 'TEST08', avatar_url: motionFixture.oauth ? '/art/network/guest-baddie.webp' : null, created_at };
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
  let tourStatus = motionFixture.recentSignup ? 'welcome' : 'idle';
  let tourRevision = 0;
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

  const exp = Math.floor(now / 1000) + 3600;
  const encode = (obj: object) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const access_token = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: id, aud: 'authenticated', exp }) + '.fixture';
  const session = {
    access_token, refresh_token: 'fixture', token_type: 'bearer', expires_at: exp, expires_in: 3600,
    user: { id, aud: 'authenticated', user_metadata: {}, app_metadata: { provider: 'discord' },
      created_at },
  };
  if (signedIn) {
    await page.addInitScript(({ key, session }) => localStorage.setItem(key, JSON.stringify(session)), {
      key: 'sb-127-auth-token', session,
    });
  }

  await page.route(url + '/**', async route => {
    const req = route.request();
    const endpoint = new URL(req.url());
    const args = req.headers()['content-type']?.includes('application/json') ? req.postDataJSON() : null;
    const name = endpoint.pathname.split('/').at(-1);
    const json = (data: unknown) => route.fulfill({ json: data });
    switch (name) {
      case 'authorize':
        if (!motionFixture.oauth) return json([]);
        expect(endpoint.searchParams.get('code_challenge_method')?.toLowerCase()).toBe('s256');
        return route.fulfill({ status: 302, headers: { location: (endpoint.searchParams.get('redirect_to') || 'http://127.0.0.1:5173/') + '?code=qa-pkce-code' } });
      case 'token':
        if (!motionFixture.oauth) return json([]);
        expect(args.auth_code).toBe('qa-pkce-code');
        expect(args.code_verifier).toBeTruthy();
        return json(motionFixture.recentSignup ? { ...session, user: { ...session.user, created_at: new Date().toISOString() } } : session);
      case 'network_onboarding_v1':
        if (args?.p_action === 'skip') { tourStatus = 'skipped'; tourRevision++; }
        return json({ status: tourStatus, revision: tourRevision, step: null, completedAt: null });
      case 'network_announcements':
        return json([
          { id: 'ab080000-0000-4000-8000-000000000051', title: 'Killeя Amøng Us patch notes', body: 'Full playtest notes for the test environment.', published_at: created_at },
          { id: 'ab080000-0000-4000-8000-000000000052', title: 'Inside the new collection', body: 'The complete fixture collection announcement.', published_at: created_at },
        ]);
      case 'network_destination_visits':
        return json([{ slug: 'poker', launch_count: 3, last_launched_at: created_at }]);
      case 'get_network_progress':
        return json({ achievements: [{ id: 'both-doors', name: 'Both Doors Open', awarded_at: created_at }] });
      case 'network_member_economy_v1':
        return json({ enabled: true, balance: 140, catalog: [],
          rep: { xp: 310, level: 1, floor: 0, next: 500, rank: { name: 'LURKER', color: '#bdcd91' } },
          stash: [
            { id: 'banner-fixture', name: 'North Wing', category: 'banner', asset: '/art/network/poker-room.webp', color: '#b8ce93', acquired_at: created_at, equipped: ['network'] },
            { id: 'frame-fixture', name: 'Silver Arc', category: 'avatar-frame', asset: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" fill="none" stroke="#ccd9a9" stroke-width="4"/><circle cx="60" cy="60" r="51" fill="none" stroke="#7b8f62" stroke-width="1" stroke-dasharray="15 4 6 3"/></svg>'), acquired_at: created_at, equipped: ['network'] },
            { id: 'title-fixture', name: 'Night Shift', category: 'title', asset: null, acquired_at: created_at, equipped: ['network'] },
          ],
          missions: [{ id: 'home-objective', name: 'Three Nights', count: 2, target: 3, category: 'daily', status: 'in progress' }],
        });
      case 'network_degen_loadouts_v1': return json({ loadouts: [] });
      case 'profiles': return json(endpoint.searchParams.get('id')?.startsWith('in.') ? people : profile);
      case 'friendships': return json(people.map(person => ({ requester: id, addressee: person.id })));
      case 'user_roles': return json({ role: 'player' });
      case 'notifications':
        return route.fulfill({ json: unread, headers: { 'content-range': '*/' + unread.length } });
      case 'network_events':
        return json(endpoint.searchParams.has('id') ? event : endpoint.searchParams.get('ends_at')?.startsWith('gt.') ? [event] : motionFixture.oauth ? [{
          ...event, id: 'ab080000-0000-4000-8000-000000000037', title: 'Opening night replay',
          starts_at: new Date(now - 90_000_000).toISOString(), ends_at: new Date(now - 85_000_000).toISOString(), recap_post_id: postId,
        }] : []);
      case 'network_event_rsvps':
        if (req.method() === 'POST' || req.method() === 'DELETE') {
          lockedIn = req.method() === 'POST';
          return route.fulfill({ status: 204 });
        }
        return json(lockedIn ? [{ event }] : []);
      case 'network_destination_catalog_v1':
        await motionFixture.catalogReady;
        return json(catalogFixture.map(game => ({ ...game, launch_url: game.launch_url ? launcher : null })));
      case 'read_network_challenges_v1':
        return json(motionFixture.challenge ? [{
          id: 'ab080000-0000-4000-8000-000000000040', status: challengeStatus, incoming: true,
          player_name: 'Vale', destination_name: 'FØLDED', destination_slug: 'poker', launch_url: launcher,
          message: 'Meet me in The Ø.', created_at,
        }] : []);
      case 'respond_network_challenge_v1':
        challengeStatus = args.p_accept ? 'accepted' : 'declined';
        return json(challengeStatus);
      case 'launch_network_destination_v1':
        launched.push(args.p_slug);
        return json(launcher);
      case 'read_my_deoen_v1': return json({ finish: 'flash', status: '', portrait: profile.avatar_url });
      case 'read_house_highlight_v1': return json(null);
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
  await page.locator('.app-brand .cn-base').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(image => image.loading !== 'lazy').map(image => image.decode()));
  });
}

async function openNavigation(page: Page) {
  await page.locator('.app-header').waitFor();
  const menu = page.getByRole('button', { name: 'Open navigation' });
  if (await menu.isVisible() && await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
  return page.getByRole('navigation', { name: 'Main navigation' });
}

for (const width of [390, 1440]) {
  test(`keeps ACID TRIP in phase across login and Network navigation at ${width}px`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 844 });
    await mockNetwork(page, false);
    const atmosphere = page.locator('.co-atmosphere');
    const light = atmosphere.locator('.co-atmosphere__light--lime');
    const photoRequests: string[] = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname.endsWith('/headquarters.webp')) photoRequests.push(request.url());
    });

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in to CRASHØUT' })).toBeVisible({ timeout: 15000 });
    await expect(atmosphere).toHaveAttribute('data-scene', 'signin');
    await expect(page.locator('.signin-identity')).toHaveCSS('background-image', 'none');
    await expect(page.locator('.signin-identity .cn-base')).toBeVisible();
    await expect(atmosphere).toHaveAttribute('aria-hidden', 'true');
    await expect(atmosphere).toHaveCSS('pointer-events', 'none');

    await page.goto('/');
    const start = async () => {
      await expect(atmosphere).toHaveAttribute('data-scene', 'gate');
      return atmosphere.evaluateHandle(node => ({
        node,
        drifts: [...node.querySelectorAll('.co-atmosphere__light')].map(light => ({
          light, animation: light.getAnimations().find(animation => animation instanceof CSSAnimation)!,
        })),
      }));
    };
    const check = async (original: Awaited<ReturnType<typeof start>>, scene: string) => {
      await expect(atmosphere).toHaveCount(1);
      await expect(atmosphere).toHaveAttribute('data-scene', scene);
      const initial = await original.evaluate(({ drifts }) => drifts.map(({ animation }) => Number(animation.currentTime)));
      await expect.poll(() => atmosphere.evaluate((node, { saved, initial }) =>
        node === saved.node && saved.drifts.every(({ light, animation }, i) =>
          light.parentElement === node && light.getAnimations().includes(animation) &&
          Number(animation.currentTime) > initial[i]), { saved: original, initial })).toBe(true);
    };

    const guest = await start();
    await page.getByRole('button', { name: /enter the ø/i }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('.signin-identity')).toHaveCSS('background-image', 'none');
    await page.getByRole('button', { name: 'Create an account' }).click();
    await expect(page.getByRole('heading', { name: 'Join the network' })).toBeVisible();
    await check(guest, 'signin');
    await page.goBack();
    await check(guest, 'gate');
    await page.goForward();
    await check(guest, 'signin');
    expect(photoRequests).toEqual([]);

    await mockNetwork(page, true);
    await page.goto('/');
    const member = await start();
    await page.getByRole('button', { name: /enter the ø/i }).click();
    await expect(page).toHaveURL(/\/home$/);
    await check(member, 'network');
    const hero = page.locator('.member-home-hero');
    await expect(hero).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await hero.evaluate(node => [node, ...node.querySelectorAll('*')].some(element =>
      getComputedStyle(element).backgroundImage.includes('headquarters.webp')))).toBe(false);
    await expect(hero.getByRole('button', { name: 'Edit status' })).toBeVisible();
    await (await openNavigation(page)).getByRole('link', { name: 'AFTERHØURS' }).click();
    await expect(page).toHaveURL(/\/afterhours$/);
    await check(member, 'network');
    await page.goBack();
    await expect(page).toHaveURL(/\/home$/);
    await check(member, 'network');
    await page.goForward();
    await expect(page).toHaveURL(/\/afterhours$/);
    await check(member, 'network');

    await (await openNavigation(page)).getByRole('link', { name: 'Application Preferences' }).click();
    await page.getByRole('button', { name: 'Motion settings' }).click();
    const movement = page.getByRole('checkbox', { name: 'Atmospheric movement' });
    await movement.uncheck();
    await expect(light).toHaveCSS('animation-play-state', 'paused');
    const time = () => member.evaluate(({ drifts }) => Number(drifts[1].animation.currentTime));
    const waitForFrames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await waitForFrames();
    const pausedAt = await time();
    await waitForFrames();
    expect(await time()).toBe(pausedAt);
    await movement.check();
    await expect(light).toHaveCSS('animation-play-state', 'running');
    await check(member, 'network');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Effects on' }).click();
    await expect(light).toHaveCSS('animation-play-state', 'paused');
    await page.getByRole('button', { name: 'Effects off' }).click();
    await check(member, 'network');

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(light).toHaveCSS('animation-play-state', 'paused');
    await waitForFrames();
    const hiddenAt = await time();
    await waitForFrames();
    expect(await time()).toBe(hiddenAt);
    await page.evaluate(() => {
      Reflect.deleteProperty(document, 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await check(member, 'network');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(light).toHaveCSS('animation-name', 'none');
    await expect(light).toHaveCSS('transition-duration', '0s');
  });
}

test('keeps one canvas through sidebar visits, scroll, history and sign-out', async ({ page }) => {
  test.setTimeout(90_000);
  await mockNetwork(page, true);
  await mockCompanionPlayback(page, id);
  const catalog: { items: Cosmetic[] } = JSON.parse(await readFile('src/degen/catalog.json', 'utf8'));
  const starter = Object.fromEntries(catalog.items.filter(item => item.kind === 'primary' && item.collection === 'no-change')
    .map(item => [item.slot, item.id]));
  let reads = 0;
  await page.route('**/rpc/network_degen_loadouts_v1', route => {
    reads++;
    return route.fulfill({ json: { loadouts: [{ slot: 1, active: true, name: 'Original', items: starter, revision: 1 }] } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/home');
  const canvas = page.locator('.resident canvas');
  await expect(canvas).toHaveAttribute('data-state', /^(ready|unavailable)$/, { timeout: 20000 });
  await expect(page.locator('.resident')).toBeVisible();
  async function checkDeoenMenu() {
    const group = page.getByRole('group', { name: 'DeØen interactions' });
    await page.getByRole('button', { name: 'Interact with your DeØen' }).click();
    await expect(group.getByRole('button', { name: 'D2D' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(group).toHaveCount(0);
  }
  await checkDeoenMenu();
  const original = await canvas.elementHandle();
  const initialReads = reads;
  const figure = page.locator('.resident');
  await page.getByRole('button', { name: 'Pause scene motion' }).click();
  await expect(figure).toHaveAttribute('data-pose', 'still');
  const pausedSpot = await figure.getAttribute('style');
  const nav = await openNavigation(page);
  // Chromium rounds the intersection of a CSS-scaled figure to fractional pixels.
  await expect(figure).toBeInViewport({ ratio: .99999 });
  await nav.getByRole('link', { name: 'AFTERHØURS' }).click();
  await expect(page).toHaveURL(/\/afterhours$/);
  await expect(figure).toHaveAttribute('data-pose', 'still');
  expect(await figure.getAttribute('style')).toBe(pausedSpot);
  const position = await figure.boundingBox();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await figure.boundingBox()).toEqual(position);
  expect(await canvas.evaluate((node, initial) => node === initial, original)).toBe(true);
  expect(await figure.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height * .85);
    return !!target && !target.closest('.resident-range');
  })).toBe(true);
  await (await openNavigation(page)).getByRole('link', { name: 'Game Library' }).click();
  await expect(page).toHaveURL(/\/games$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/afterhours$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/games$/);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(figure).toBeInViewport({ ratio: .99999 });
  expect(await canvas.evaluate((node, initial) => node === initial, original)).toBe(true);
  expect(reads).toBe(initialReads);
  await openNavigation(page);
  await page.getByRole('button', { name: 'Resume DeØen motion' }).click();
  await expect(figure).toHaveAttribute('data-pose', 'walk', { timeout: 15000 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await checkDeoenMenu();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.resident-range')).toHaveCount(0);
});

test('opens the AFTERHØURS feed and Game Library across viewports', async ({ page }, info) => {
  await mockNetwork(page, true);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const [width, height] of [[1440, 1000], [390, 844], [320, 812]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/hangout');
    await ready(page);
    await expect(page.getByRole('heading', { name: 'AFTERHØURS' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your circle' })).toHaveCount(0);
    await expect(page.getByRole('main').getByText('Anyone up for a few rounds before the bracket?')).toBeVisible();
    expect(await page.locator('.cn-wordmark .cn-layer').count()).toBe(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(`hangout-fixture-${width}.png`), fullPage: true });
    await (await openNavigation(page)).getByRole('link', { name: 'Game Library' }).click();
    await expect(page.locator('.hub-directory .destination-card h2')).toHaveText(gameNames);
    const cards = page.locator('.the-o-world');
    await expect(cards.locator('.poster-scene')).toHaveCount(3);
    await expect(cards.first().locator('.poster-scene')).toHaveAttribute('src', catalogFixture[0].hero_url!);
    await expect(cards.last().getByText('Coming soon', { exact: true })).toBeVisible();
    await expect(cards.last().getByRole('link', { name: /Enter|Play/ })).toHaveCount(0);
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
  await expect(page).toHaveURL(new RegExp('/afterhours/post/' + postId));
  await expect(main.getByLabel('Write a reply')).toBeVisible();
  await (await openNavigation(page)).getByRole('link', { name: 'Messages' }).click();
  await expect(main.getByRole('heading', { name: 'Friends only' })).toBeVisible();
  await main.getByRole('textbox', { name: 'Write a post' }).fill('Friends-only preview post');
  await main.getByRole('textbox', { name: 'Write a post' }).press('Enter');
  await expect(main.getByText('Friends-only preview post')).toBeVisible();
  expect(api.published).toEqual([{ body: 'Friends-only preview post', audience: 'friends' }]);
  await (await openNavigation(page)).getByRole('link', { name: 'Events', exact: true }).click();
  await main.getByRole('link', { name: /Afterhours arcade bracket/ }).first().click();
  await main.getByRole('button', { name: 'Lock in', exact: true }).click();
  await expect(main.getByText('Added to My Lock-In’s.')).toBeVisible();
  await page.goto('/events');
  await expect(main.getByRole('region', {name: 'Your saved events'}).getByRole('link', {name: /Afterhours arcade bracket/})).toBeVisible();
  await page.goto('/asset-08#admin');
  await expect(main.getByText('Staff access is required.')).toBeVisible();
  await (await openNavigation(page)).getByRole('link', { name: 'Game Library' }).click();
  await main.getByRole('link', { name: 'Enter FØLDED' }).click();
  await expect(page).toHaveURL(launcher);
  expect(api.launched).toEqual(['poker']);
});

test('shares release preferences between routes and starts the regular auth flow', async ({ page }, info) => {
  await mockNetwork(page, false);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/asset-08');
  await expect(page.getByRole('heading', {name: 'Sign in to CRASHØUT'})).toBeVisible();
  await expect(page.locator('.application-shell')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('signed-out-390.png') });
  let authorization: URL | undefined;
  await page.route('**/auth/v1/authorize?**', route => {
    authorization = new URL(route.request().url());
    return route.fulfill({ body: 'OAuth provider fixture' });
  });
  await page.getByRole('main').getByRole('button', { name: 'Create an account', exact: true }).click();
  const dialog = page.getByRole('main');
  await expect(dialog.locator('input')).toHaveCount(0);
  if (process.env.VITE_TELEGRAM_AUTH_ENABLED === 'true') {
    await expect(dialog.getByRole('button', { name: 'Continue with Telegram' })).toBeVisible();
  }
  await dialog.getByRole('button', { name: 'Continue with Discord' }).click();
  await expect.poll(() => authorization?.searchParams.get('provider')).toBe('discord');
  expect(authorization?.searchParams.get('code_challenge_method')?.toLowerCase()).toBe('s256');
  expect(authorization?.searchParams.get('redirect_to')).toBe('http://127.0.0.1:5173/');
  if (process.env.VITE_TELEGRAM_AUTH_ENABLED === 'true') {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Continue with Telegram' }).click();
    await expect.poll(() => authorization?.searchParams.get('provider')).toBe('custom:telegram');
    expect(authorization?.searchParams.get('redirect_to')).toBe('http://127.0.0.1:5173/');
  }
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
  await page.goto('/hangout');
  const root = page.locator('.vfx-root');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });

  await expect(page.locator('.cn-o')).toBeVisible();
  await expect(root).not.toHaveAttribute('data-vfx-sequence', 'ignition');
  await expect.poll(api.subscribed).toBeTruthy();
  api.notify('New game challenge');
  const inbox = page.locator('.app-notifications [data-vfx-part="inbox"]');
  await expect(inbox).toHaveAttribute('data-tone', 'green');
  await expect(inbox).toHaveCount(0);
  api.refreshNotification('New reply to your post');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(inbox).toHaveAttribute('data-tone', 'violet');

  const composer = page.getByRole('main').getByRole('textbox', { name: 'Write a post' });
  await composer.fill('A verified feed update');
  await page.getByRole('button', {name: 'Publish',exact:true}).click();
  await expect(page.getByRole('main').getByText('A verified feed update')).toBeVisible();
  await expect(root).toHaveAttribute('data-vfx-effect', 'community-activity');

  await nav.getByRole('link', { name: 'Call Øuts' }).click();
  await expect.poll(() => observed('callout-incoming')).toBe(true);
  const challenge = page.locator('.challenge-card').filter({ hasText: 'Vale challenged you' });
  await challenge.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(challenge.getByRole('status')).toHaveText('Accepted');
  await expect(root).toHaveAttribute('data-vfx-effect', 'callout-accepted');
  await page.screenshot({ path: info.outputPath('callout-accepted.png') });

  await nav.getByRole('link', { name: 'Game Library' }).click();
  await expect(page.getByText('Loading games…')).toBeVisible();
  loadCatalog();
  await expect(page.getByRole('heading', { name: /THE Ø/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Enter FØLDED' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('the-o-library-desktop.png') });
  await nav.getByRole('link', { name: 'AFTERHØURS' }).click();
  await expect.poll(() => observed('ignition')).toBe(false);
});

test('motion controls survive a reload and honor keyboard, touch, reduced motion and visibility', async ({ browser }, info) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await mockNetwork(page, true);
    await page.goto('http://127.0.0.1:5173/hangout');
    const root = page.locator('.vfx-root');
    await (await openNavigation(page)).getByRole('link', { name: 'Application Preferences' }).click();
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
    const arena = (await openNavigation(page)).getByRole('link', { name: 'Game Library' });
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
    await (await openNavigation(page)).getByRole('link', { name: 'Application Preferences' }).click();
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
  await mockNetwork(page, true);
  await page.goto('/hangout');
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

for (const width of [320, 375, 390, 430, 768]) {
  test(`mobile navigation preserves the application at ${width}px`, async ({ page }) => {
    await mockNetwork(page, true);
    await page.setViewportSize({ width, height: 700 });
    await page.emulateMedia({ reducedMotion: width === 390 ? 'no-preference' : 'reduce' });
    await page.goto('/hangout');
    await expect(page.getByRole('heading', { name: 'AFTERHØURS', exact: true })).toBeVisible({ timeout: 15000 });
    const menu = page.getByRole('button', { name: 'Open navigation' });
    const drawer = page.getByRole('dialog', { name: 'NetwØrk navigation' });
    await expect(drawer).toHaveCount(0);
    const header = await page.locator('.app-header').boundingBox();
    expect(header?.height).toBeGreaterThanOrEqual(56);
    expect(header?.height).toBeLessThanOrEqual(64);
    await menu.click();
    await expect(drawer).toBeVisible();
    const close = drawer.getByRole('button', { name: 'Close navigation' });
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(drawer.getByRole('button', { name: 'Sign out' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await menu.click();
    await page.locator('.app-scrim').click({ position: { x: width - 10, y: 100 } });
    await expect(menu).toBeFocused();
    const nav = await openNavigation(page);
    await expect(nav.getByRole('link', { name: 'Administration' })).toHaveCount(0);
    await nav.getByRole('link', { name: 'Messages' }).click();
    await expect(page).toHaveURL(/\/messages$/);
    await expect(drawer).toHaveCount(0);
    await expect(page.getByRole('main')).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Messages', exact: true })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'AFTERHØURS', exact: true })).toBeVisible();
    await page.goForward();
    await expect(page.getByRole('heading', { name: 'Messages', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('link', { name: 'Your account' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

for (const width of [1024, 1440]) {
  test(`desktop sidebar respects group and width preferences at ${width}px`, async ({ page }) => {
    await mockNetwork(page, true);
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/games');
    const nav = await openNavigation(page);
    const sidebar = page.locator('.app-sidebar');
    const library = nav.getByRole('link', { name: 'Game Library' });
    await expect(library).toHaveAttribute('aria-current', 'page');
    expect((await sidebar.boundingBox())?.width).toBe(250);
    const gameGroup = nav.getByRole('button', { name: 'THE Ø', exact: true });
    await gameGroup.click();
    await expect(library).toBeHidden();
    await page.reload();
    await expect(gameGroup).toHaveAttribute('aria-expanded', 'false');
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(library).toHaveAttribute('title', 'Game Library');
    expect((await sidebar.boundingBox())?.width).toBe(68);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    await nav.getByRole('link', { name: /DEGEN KILLERS CLUB/i }).click();
    await expect(page).toHaveURL(/\/games\/degen-killers-club$/);
    await expect(library).not.toHaveAttribute('aria-current');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}


async function recordArrival(page: Page, folder: string) {
  const devtools = await page.context().newCDPSession(page);
  const frames: { data: string; time: number }[] = [];
  devtools.on('Page.screencastFrame', frame => {
    if (frame.metadata.timestamp !== undefined) frames.push({ data: frame.data, time: frame.metadata.timestamp });
    void devtools.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {});
  });
  await devtools.send('Page.startScreencast', { format: 'jpeg', quality: 73, maxWidth: 1280, maxHeight: 900 });
  return async () => {
    await devtools.send('Page.stopScreencast');
    await devtools.detach();
    await mkdir(folder, { recursive: true });
    await Promise.all(frames.map((frame, index) => writeFile(folder + '/' + index + '.jpg', Buffer.from(frame.data, 'base64'))));
    await writeFile(folder + '/timestamps.json', JSON.stringify(frames.map(frame => frame.time)));
  };
}

test('plays the standalone website arrival, completes OAuth signup and opens the independent personal Home', async ({ page }, info) => {
  test.setTimeout(90_000);
  await mockNetwork(page, false, { oauth: true, recentSignup: true });
  await page.setViewportSize({ width: 1440, height: 960 });
  const stopRecording = process.env.ARRIVAL_EVIDENCE === '1' ? await recordArrival(page, info.outputPath('arrival-frames')) : undefined;
  await page.goto('/');
  const arrival = page.getByRole('main', { name: 'CRASHØUT NETWØRK entrance' });
  const root = page.locator('.vfx-root');
  await expect(arrival.getByRole('heading')).toHaveText('WE’RE ALL A LITTLE FUCKED UP HERE.');
  await expect(arrival.getByRole('button', { name: '• ENTER THE Ø •' })).toBeVisible();
  await expect(page.locator('.app-header, .app-sidebar, .feed-composer, .economy-balance')).toHaveCount(0);
  await expect(root).toHaveAttribute('data-vfx-sequence', 'ignition');
  if (process.env.ARRIVAL_EVIDENCE === '1') {
    await page.screenshot({ path: info.outputPath('01-website-entrance-desktop.png') });
    await expect.poll(() => page.locator('[data-vfx-part="arrival-drop"]').evaluate(node =>
      node.getAnimations().some(animation => animation.playState === 'running'))).toBe(true);
    await page.screenshot({ path: info.outputPath('02-website-ooze-desktop.png') });
  }
  await page.waitForTimeout(3500);
  await expect(arrival).toBeVisible();
  await arrival.getByRole('button').press('Enter');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('.app-header')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Sign in to CRASHØUT' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('03-login-desktop.png') });
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByRole('button', { name: 'Continue with Discord' }).click();
  await expect(page.getByText('YØU’RE ONE OF US NOW.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'WELCØME, FUCKER.' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('04-member-initiation-desktop.png') });
  await page.getByRole('button', { name: 'I’LL FIGURE IT OUT.' }).click();
  await expect(page).toHaveURL(/\/home$/);
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'Add your DeØen' })).toHaveAttribute('href','/degen');
  await expect(main.getByLabel('Your Workshop figure')).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'WELCOME FUCKERS.' })).toBeInViewport();
  await expect(main.getByRole('textbox', { name: 'Write a post' })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('05-personal-home-desktop.png'), fullPage: true });
  await stopRecording?.();
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  expect(await nav.getByRole('group', { name: 'NETWØRK', exact: true }).getByRole('link').first().textContent()).toBe('Home');
  await main.getByRole('button', { name: 'Next story' }).click();
  await expect(main.getByRole('button', { name: 'Take the tour' })).toBeVisible();
  await main.getByRole('button', { name: 'Next story' }).click();
  await expect(main.getByRole('heading', { name: /DEGEN KILLERS CLUB patch notes/i })).toBeInViewport();
  await main.getByRole('button', { name: 'Next story' }).click();
  await expect(main.getByRole('heading', { name: 'Inside the new collection' })).toBeInViewport();
  await main.getByRole('link', { name: 'Read article' }).click();
  await expect(page.getByText('The complete fixture collection announcement.')).toBeVisible();
  await nav.getByRole('link', { name: 'AFTERHØURS' }).click();
  await expect(page.getByRole('heading', { name: 'AFTERHØURS', exact: true })).toBeVisible();
  await expect(main.getByRole('link', { name: /browse games|enter the ø/i })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('06-hangout-desktop.png') });
  await nav.getByRole('link', { name: 'Game Library' }).click();
  await expect(page.getByRole('heading', { name: /THE Ø/ })).toBeVisible();
  await expect(root).not.toHaveAttribute('data-vfx-sequence', 'ignition');
  await expect(arrival).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('07-game-library-desktop.png') });
  await page.getByRole('link', { name: 'CRASHØUT NETWØRK home' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto('/');
  await arrival.getByRole('button').click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(arrival).toHaveCount(0);
  await expect(page.getByText('YØU’RE ONE OF US NOW.')).toHaveCount(0);
  const newTab = await page.context().newPage();
  try {
    await mockNetwork(newTab, true);
    await newTab.goto('http://127.0.0.1:5173/');
    await newTab.getByRole('button',{name:/ENTER THE Ø/}).click();
    await expect(newTab).toHaveURL(/\/home$/);
    await expect(newTab.getByRole('main', { name: 'CRASHØUT NETWØRK entrance' })).toHaveCount(0);
  } finally {
    await newTab.close();
  }

});

test('waits for an existing member at every root visit and preserves mobile navigation and reduced motion', async ({ page }, info) => {
  test.setTimeout(45_000);
  await mockNetwork(page, true, { oauth: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const arrival = page.getByRole('main', { name: 'CRASHØUT NETWØRK entrance' });
  await expect(arrival).toBeVisible();
  await expect(page.locator('.vfx-root')).toHaveAttribute('data-vfx-state', 'static');
  await expect.poll(() => arrival.evaluate(node => node.getAnimations({ subtree: true }).length)).toBe(0);
  await page.screenshot({ path: info.outputPath('08-returning-reduced-arrival-mobile.png') });
  await arrival.getByRole('button', { name: '• ENTER THE Ø •' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { name: 'fixture_player', exact: true })).toBeVisible();
  await expect(page.getByText('YØU’RE ONE OF US NOW.')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Add your DeØen' })).toBeVisible();
  await expect(page.locator('.member-home-hero')).toHaveAttribute('data-moving', 'false');
  for (const width of [320, 375, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width === 390) await page.screenshot({ path: info.outputPath('09-personal-home-mobile.png'), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const reel = page.locator('.personal-reel');
  await reel.scrollIntoViewIfNeeded();
  const bounds = (await reel.boundingBox())!;
  const device = await page.context().newCDPSession(page);
  await device.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const y = Math.round(bounds.y + bounds.height / 3);
  const right = Math.round(bounds.x + bounds.width * .91);
  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: right, y }] });
  for (let step = 1; step <= 8; step++) {
    await device.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: Math.round(right - bounds.width * .8 * step / 8), y }],
    });
  }
  await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByRole('button', { name: 'Take the tour' })).toBeInViewport();
  await device.detach();
  const nav = await openNavigation(page);
  await expect(nav.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: info.outputPath('10-home-sidebar-mobile.png') });
  await nav.getByRole('link', { name: 'AFTERHØURS' }).click();
  await expect(page).toHaveURL(/\/afterhours$/);
  await expect(page.getByRole('heading', { name: 'AFTERHØURS' })).toBeVisible();
  await page.goto('/');
  await arrival.getByRole('button').click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(arrival).toHaveCount(0);
});

test('keeps a valid content link through provider sign-in without replaying the website entrance', async ({ page }) => {
  await mockNetwork(page, false, { oauth: true });
  await page.goto('/objectives');
  await expect(page.getByRole('main', { name: 'CRASHØUT NETWØRK entrance' })).toHaveCount(0);
  await page.getByRole('main').getByRole('button', { name: 'Continue with Discord' }).click();
  await expect(page).toHaveURL(/\/objectives$/);
  await expect(page.locator('.app-sign-out')).toHaveCount(1);
  await expect(page.getByRole('main', { name: 'CRASHØUT NETWØRK entrance' })).toHaveCount(0);
});

test('tries on an individual head and a full set inside the mobile Exchange', async ({ page }) => {
  test.setTimeout(60_000);
  await mockNetwork(page, true);
  const common = { collection_id: 'degen-loaded-dice', collection_name: 'Loaded Dice', games: [], equipped: [],
    rarity: 'rare', rarity_name: 'Rare', color: '#ae90ff', eligible: true, created_at: new Date().toISOString() };
  const catalog = [
    { ...common, id: 'snake-eyes', category: 'degen-primary', name: 'Snake Eyes', price: 1300,
      asset: '/assets/degen/v5/drop-head-snake-eyes.glb', preview: '/assets/degen/v5/drop-head-snake-eyes.webp' },
    { ...common, id: 'set', category: 'bundle', name: 'Loaded Dice Complete Set', price: 5200,
      asset: '/assets/degen/v5/loaded-dice.webp', preview: '/assets/degen/v5/loaded-dice.webp' },
  ];
  await page.route('**/rpc/network_member_economy_v1', route => route.fulfill({ json: { enabled: true, balance: 9000, catalog, stash: [] } }));
  const writes: string[] = [];
  page.on('request', req => {
    if (req.url().includes('/network_purchase_v1') || req.url().includes('/network_degen_save_v1')) writes.push(req.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/exchange/degen?show=loaded-dice');
  const inspection = page.getByRole('region', { name: 'Loaded Dice', exact: true });
  await inspection.getByRole('button', { name: 'Inspect Snake Eyes' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Try on in 3D' }).click();
  await expect(dialog.locator('canvas')).toHaveAttribute('data-state', /^(ready|unavailable)$/, { timeout: 20_000 });
  await expect(page).toHaveURL(/\/exchange\/degen\?show=loaded-dice$/);
  await dialog.getByRole('button', { name: 'Close item preview' }).click();
  await expect(page.locator('.exchange-tryon')).toHaveCount(0);
  await inspection.getByRole('button', { name: 'View set offer' }).click();
  await dialog.getByRole('button', { name: 'Try on in 3D' }).click();
  await dialog.getByText('Included pieces (5)').click();
  await expect(dialog.getByRole('listitem')).toHaveCount(5);
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Snake Eyes' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([]);
});
