import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { localSql, seedNetworkSession } from './helpers/networkSession';

test('locks in an event on Events and replies to a post in AFTERHØURS', async ({ page }) => {
  const member = await seedNetworkSession(page, 'Hangout QA');
  const id = randomUUID();
  const giveaway = 'Hangout giveaway ' + id.slice(0, 8);
  const thread = 'Hangout invitation ' + id.slice(0, 8);
  localSql(`insert into public.network_events(id,kind,title,description,starts_at,ends_at)
    values ('${id}','giveaway','${giveaway}','Join the giveaway on the Network.',now()+interval '1 hour',now()+interval '2 hours');
    insert into network_feed.entries(author_id,audience,body) values ('${member}','network','${thread}');`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/hangout');
  const main = page.getByRole('main');
  await expect(main.getByText(thread)).toBeVisible();
  await expect(main.getByRole('link', {name:'Browse Games'})).toHaveCount(0);
  await page.goto('/events/' + id);
  await main.getByRole('button', { name: 'Lock in', exact: true }).click();
  await page.goto('/events');
  await main.getByRole('region', {name:'Your saved events'}).getByText(giveaway).click();
  await main.getByRole('button', { name: 'Remove Lock-In' }).click();
  await page.goto('/afterhours');
  const post = main.locator('.feed-post').filter({hasText:thread});
  await post.getByRole('button',{name:'React',exact:true}).click();
  await expect(post.getByRole('button',{name:'Remove reaction'})).toBeVisible();
  await post.getByRole('link',{name:'0 replies'}).click();
  await main.getByLabel('Write a reply').fill('Already locked in.');
  await main.getByRole('button',{name:'Reply',exact:true}).click();
  await expect(main.getByText('Already locked in.')).toBeVisible();
});

test('CrashØut FM plays audio and changes tracks', async ({ page }) => {
  await seedNetworkSession(page, 'Radio QA');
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
  await page.goto('/radio');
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
  await clip.getByRole('link', { name: 'Open highlight' }).click();
  await expect(page.getByRole('heading', { name: 'Conversation' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Join this clip’s table/ })).toHaveCount(0);
  await page.goto('/#dashboard');
  const royalty = page.getByRole('region', { name: 'CrashØut Royalty' });
  await expect(royalty.getByText('Today’s top clip')).toBeVisible();
  await expect(royalty.getByText('Royalty video fixture')).toBeVisible();
  await expect(royalty.locator('video')).toHaveAttribute('src', /network-clips/);
  await expect.poll(() => royalty.locator('video').evaluate(video => (video as HTMLVideoElement).readyState)).toBeGreaterThan(0);
});
