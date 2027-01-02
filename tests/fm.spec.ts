import { expect, test, type Page } from '@playwright/test';
import { Buffer } from 'node:buffer';

type FMWindow = Window & { fmMedia: HTMLAudioElement[] };
const host = 'https://crashout-fm.pages.dev';
const folded = ['PØCKET ACES', 'RAISE IT', 'RENT ØN RIVER', 'UNDER THE FELT'];
const network = ['BØØTLEG BITCH', 'TIME HØP'];

async function member(page: Page) {
  const api = process.env.VITE_SUPABASE_URL;
  if (!api || new URL(api).hostname !== '127.0.0.1') throw Error('Set VITE_SUPABASE_URL to a localhost fixture URL.');
  const expiry = Math.floor(Date.now() / 1000) + 1800;
  const user = { id: 'e2000000-0000-4000-8000-000000000001', aud: 'authenticated', created_at: new Date().toISOString(),
    user_metadata: {}, app_metadata: {} };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: user.id, exp: expiry }) + '.Zml4dHVyZQ';
  await page.addInitScript(({ key, user, access, expiry }) => {
    const fm = window as FMWindow;
    fm.fmMedia = [];
    const NativeAudio = Audio;
    window.Audio = function (src?: string) {
      const player = new NativeAudio(src);
      fm.fmMedia.push(player);
      return player;
    } as typeof Audio;
    localStorage.setItem(key, JSON.stringify({ access_token: access, refresh_token: 'fixture', token_type: 'bearer',
      expires_at: expiry, user }));
  }, { key: `sb-${new URL(api).hostname.split('.')[0]}-auth-token`, user, access, expiry });
  await page.route(api + '/**', async route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    const json = name === 'user' ? user : name === 'profiles' ? {
      player_id: 'FM0001', username: 'fm_qa', display_name: 'FM QA', created_at: user.created_at
    } : name === 'user_roles' ? { role: 'player' } : [];
    await route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
}

function wave() {
  const samples = 24_000 * 2;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24_000, 24);
  wav.writeUInt32LE(48_000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  return wav;
}

const panel = (page: Page) => page.getByRole('region', { name: 'CrashØut FM', exact: true });
const title = (page: Page) => panel(page).locator('.fm-track strong');
const audio = (page: Page) => page.evaluate(() => {
  const items = (window as FMWindow).fmMedia;
  const media = items[0];
  return { count: items.length, src: media?.currentSrc || media?.src, elapsed: media?.currentTime,
    paused: media?.paused, ready: media?.readyState };
});

async function confirmPlaying(page: Page, expected: string) {
  await expect(title(page)).toHaveText(expected);
  await expect(panel(page).getByRole('status')).toHaveText('Now playing');
  await expect.poll(async () => (await audio(page)).elapsed).toBeGreaterThan(0);
}

test('FM keeps one player, preserves navigation and ignores rapid stale switches', async ({ page }) => {
  await member(page);
  const titles = [...folded, ...network];
  await page.route(host + '/station/manifest.json', route => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' },
    json: {
      version: 1, defaultPlaylist: 'folded',
      tracks: titles.map((title, i) => ({ id: 'track-' + i, title, creator: 'CrashØut NetwØrk',
        sources: [{ url: '/media/' + i + '.wav', type: 'audio/wav' }] })),
      playlists: [{ id: 'folded', title: 'FØlded', tracks: folded.map((_, i) => 'track-' + i) },
        { id: 'crashout-network', title: 'CrashØut NetwØrk', tracks: ['track-4', 'track-5'] }],
    }
  }));
  await page.route(host + '/media/*.wav', route => route.fulfill({
    body: wave(), contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  await page.goto('/radio');
  await expect(title(page)).toHaveText(network[0]);
  await panel(page).locator('summary').click();
  await expect(panel(page).getByRole('radio', { name: 'CrashØut NetwØrk' })).toBeChecked();
  await panel(page).getByRole('radio', { name: 'FØlded' }).check();
  await expect(title(page)).toHaveText(folded[0]);
  expect((await audio(page)).count).toBe(0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Space');
  await confirmPlaying(page, folded[0]);
  await panel(page).locator('fieldset').evaluate(node => {
    const [folded, network] = [...node.querySelectorAll('input')];
    network.click();
    folded.click();
    network.click();
  });
  await confirmPlaying(page, network[0]);
  await panel(page).getByRole('button', { name: 'Next track' }).click();
  await confirmPlaying(page, network[1]);
  await panel(page).getByRole('button', { name: 'Previous track' }).click();
  await confirmPlaying(page, network[0]);
  const before = await audio(page);
  await page.evaluate(() => {
    history.pushState({}, '', '/settings');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByRole('heading', { name: 'Application Preferences' })).toBeVisible();
  await page.evaluate(() => {
    history.back();
  });
  await expect(title(page)).toHaveText(network[0]);
  const after = await audio(page);
  expect(after.count).toBe(1);
  expect(after.src).toBe(before.src);
  expect(after.elapsed).toBeGreaterThanOrEqual(before.elapsed!);
  await panel(page).getByRole('button', { name: 'Pause FM' }).click();
  await panel(page).locator('summary').click();
  await panel(page).getByRole('radio', { name: 'FØlded' }).check();
  await expect(panel(page).getByRole('status')).toHaveText('Paused');
  expect((await audio(page)).paused).toBe(true);
});

test('hosted FM plays all six tracks and recovers from an unavailable track', async ({ page }, info) => {
  test.skip(!process.env.FM_VERIFY_HOSTED, 'Run with FM_VERIFY_HOSTED=1 to use the real hosted MP3s.');
  if (info.project.use.browserName === 'webkit') await page.setViewportSize({ width: 390, height: 844 });
  await member(page);
  await page.goto('/radio');
  await expect(title(page)).toHaveText(network[0]);
  await panel(page).locator('summary').click();
  await panel(page).getByRole('button', { name: 'Play FM' }).click();
  await confirmPlaying(page, network[0]);
  await panel(page).getByRole('button', { name: 'Next track' }).click();
  await confirmPlaying(page, network[1]);
  await panel(page).getByRole('radio', { name: 'FØlded' }).check();
  await confirmPlaying(page, folded[0]);
  for (const track of folded.slice(1)) {
    await panel(page).getByRole('button', { name: 'Next track' }).click();
    await confirmPlaying(page, track);
  }
  await panel(page).getByRole('radio', { name: 'CrashØut NetwØrk' }).check();
  await confirmPlaying(page, network[0]);
  await panel(page).getByRole('button', { name: 'Pause FM' }).click();
  for (const [playlist, expected] of [['FØlded', folded[0]], ['CrashØut NetwØrk', network[0]]]) {
    await panel(page).getByRole('radio', { name: playlist }).check();
    await expect(title(page)).toHaveText(expected);
    await expect(panel(page).getByRole('status')).toHaveText('Paused');
    expect((await audio(page)).paused).toBe(true);
  }
  const catalog = await page.evaluate(url => fetch(url).then(response => response.json()), host + '/station/manifest.json');
  const broken = catalog.tracks.find((item: { title: string }) => item.title === folded[0]).sources[0].url;
  await page.route(new URL(broken, host).href, route => route.fulfill({
    status: 404, headers: { 'Access-Control-Allow-Origin': '*' }
  }));
  await panel(page).getByRole('radio', { name: 'FØlded' }).check();
  expect((await audio(page)).paused).toBe(true);
  await panel(page).getByRole('button', { name: 'Play FM' }).click();
  await expect(panel(page).getByRole('alert')).toContainText('Retry or skip');
  await panel(page).getByRole('button', { name: 'Next track' }).click();
  await confirmPlaying(page, folded[1]);
  expect((await audio(page)).count).toBe(1);
});
