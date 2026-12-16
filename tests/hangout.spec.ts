import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { localSql, seedNetworkSession } from './helpers/networkSession';

test('opens both panels, locks in an event, and replies from the condensed feed', async ({ page }) => {
  const member = await seedNetworkSession(page, 'Hangout QA');
  const id = randomUUID();
  const giveaway = 'Hangout giveaway ' + id.slice(0, 8);
  const thread = 'Hangout invitation ' + id.slice(0, 8);
  localSql(`insert into public.network_events(id,kind,title,description,starts_at,ends_at)
    values ('${id}','giveaway','${giveaway}','Join the giveaway on the Network.',now()+interval '1 hour',now()+interval '2 hours');
    insert into network_feed.entries(author_id,audience,body) values ('${member}','network','${thread}');`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/hangout');
  const rail = page.getByRole('complementary', { name: 'What’s happening at CrashØut' });
  const home = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'The Hangout' });
  const eventWindow = rail.locator('.side-event-window');
  await expect(rail.getByRole('link', { name: new RegExp(giveaway) })).toBeVisible();
  const before = await eventWindow.boundingBox();
  await rail.getByRole('button', { name: 'My Lock-In’s', exact: true }).click();
  await expect(rail.getByText('Events you lock in will show up here.')).toBeVisible();
  expect(await eventWindow.boundingBox()).toEqual(before);
  await rail.getByRole('button', { name: 'Minimize My Lock-In’s' }).click();
  await rail.getByRole('link', { name: new RegExp(giveaway) }).click();
  await page.getByRole('main').getByRole('button', { name: 'Lock in', exact: true }).click();
  await expect(page.getByText('Added to My Lock-In’s.')).toBeVisible();
  await home.click();
  await rail.getByRole('button', { name: 'My Lock-In’s', exact: true }).click();
  await rail.locator('.itinerary-layer').getByRole('link', { name: new RegExp(giveaway) }).click();
  await page.getByRole('main').getByRole('button', { name: 'Remove Lock-In' }).click();
  await expect(page.getByText('Removed from My Lock-In’s.')).toBeVisible();
  await home.click();
  await expect(rail.getByText('Events you lock in will show up here.')).toBeVisible();

  await rail.getByText('Recent posts', { exact: true }).click();
  const post = rail.locator('.side-feed-post').filter({ hasText: thread });
  await post.getByRole('button', { name: 'Like post' }).click();
  await expect(post.getByRole('button', { name: 'Remove reaction' })).toBeVisible();
  await post.getByRole('button', { name: 'Quick reply' }).click();
  await post.getByRole('textbox', { name: 'Quick reply text' }).fill('Already locked in.');
  await post.getByRole('button', { name: 'Reply', exact: true }).click();
  await post.getByRole('link', { name: 'View comments (1)' }).click();
  await expect(page.getByRole('main').getByText('Already locked in.', { exact: true })).toBeVisible();

  await home.click();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await rail.getByRole('button', { name: 'Minimize right panel' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await expect(rail.getByRole('button', { name: 'Expand right panel' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await rail.getByRole('button', { name: 'Expand right panel' }).click();
  await expect(rail.getByRole('heading', { name: 'CrashØut FM' })).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Messages' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('CrashØut FM plays audio and changes tracks', async ({ page }) => {
  const dataLength = 48_000 * 8;
  const wav = Buffer.alloc(44 + dataLength);
  wav.write('RIFF', 0);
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
  wav.writeUInt32LE(dataLength, 40);
  await page.route('**/audio/playlist.json', route => route.fulfill({ json: [
    { title: 'Audio fixture 1', artist: 'QA', src: '/audio/one.wav' },
    { title: 'Audio fixture 2', artist: 'QA', src: '/audio/two.wav' },
  ] }));
  await page.route('**/audio/*.wav', route => route.fulfill({ body: wav, contentType: 'audio/wav' }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/hangout');
  const media = page.locator('.fm-panel audio');
  await expect(media).toHaveAttribute('src', '/audio/one.wav');
  await page.locator('.fm-track').click();
  await media.evaluate(audio => (audio as HTMLAudioElement).play());
  await expect.poll(() => media.evaluate(audio => (audio as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Next track' }).click();
  await expect(media).toHaveAttribute('src', '/audio/two.wav');
  await expect.poll(() => media.evaluate(audio => (audio as HTMLAudioElement).paused)).toBe(false);
});

test('publishes and plays a video in Clips and the Royalty showcase', async ({ page }) => {
  await seedNetworkSession(page, 'Clip QA');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#feed');
  await page.getByRole('button', { name: 'Clips', exact: true }).click();
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 36;
    const draw = canvas.getContext('2d')!;
    const stream = canvas.captureStream(24);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const clip = new Promise<number[]>(resolve => recorder.addEventListener('dataavailable', async event =>
      resolve([...new Uint8Array(await event.data.arrayBuffer())])));
    recorder.start();
    const tick = setInterval(() => {
      draw.fillStyle = '#48501f';
      draw.fillRect(0, 0, 64, 36);
    }, 40);
    await new Promise(resolve => setTimeout(resolve, 250));
    clearInterval(tick);
    recorder.stop();
    stream.getTracks().forEach(track => track.stop());
    return clip;
  });
  expect(bytes.length).toBeGreaterThan(0);
  await page.getByLabel('Write a post').fill('Royalty video fixture');
  await page.getByLabel('Attach a clip (optional)').setInputFiles({
    name: 'fixture.webm', mimeType: 'video/webm', buffer: Buffer.from(bytes),
  });
  const userResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/auth/v1/user');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const auth = await userResponse;
  expect(auth.ok(), 'Clip publication must pass the local Auth user check').toBe(true);
  const clip = page.getByRole('main').locator('.feed-card').filter({ hasText: 'Royalty video fixture' });
  await expect(clip.locator('video')).toHaveAttribute('src', /network-clips/);
  await page.goto('/#dashboard');
  const royalty = page.getByRole('region', { name: 'CrashØut Royalty' });
  await expect(royalty.getByText('Today’s top clip')).toBeVisible();
  await expect(royalty.getByText('Royalty video fixture')).toBeVisible();
  await expect(royalty.locator('video')).toHaveAttribute('src', /network-clips/);
  await expect.poll(() => royalty.locator('video').evaluate(video => (video as HTMLVideoElement).readyState)).toBeGreaterThan(0);
});
