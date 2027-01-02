import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [directory, origin, mode = 'release'] = process.argv.slice(2);
if (!directory || !origin || !['media', 'release'].includes(mode)) {
  throw Error('Usage: node scripts/verify-fm.mjs IMPORT_DIRECTORY HTTPS_ORIGIN [media|release]');
}
const assets = JSON.parse(await readFile(join(directory, 'assets.json'), 'utf8'));
const options = () => ({ signal: AbortSignal.timeout(45000), headers: { Origin: 'https://foldedpoker.com' } });
for (const asset of assets) {
  const url = new URL(asset.url, origin);
  const playback = options();
  playback.headers.Range = 'bytes=0-1023';
  const range = await fetch(url, playback);
  assert.equal(range.status, 206, `Range requests must work for ${url.pathname}`);
  assert.equal(range.headers.get('access-control-allow-origin'), '*');
  assert.equal(range.headers.get('content-range'), `bytes 0-1023/${asset.bytes}`);
  assert.match(range.headers.get('content-type') || '', /^audio\/mpeg\b/);
  assert.equal((await range.arrayBuffer()).byteLength, 1024);
  const full = await fetch(url, options());
  assert.equal(full.status, 200);
  const bytes = Buffer.from(await full.arrayBuffer());
  assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256);
}
console.log(`Verified byte ranges, CORS, and complete source bytes for ${assets.length} MP3s at ${origin}`);

if (mode === 'release') {
  const response = await fetch(new URL('/station/manifest.json', origin), { ...options(), cache: 'no-cache' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  const expected = JSON.parse(await readFile(join(directory, 'release/station/manifest.json'), 'utf8'));
  assert.deepEqual(await response.json(), expected);
  console.log('Verified the published catalog and both ordered playlists.');
}
