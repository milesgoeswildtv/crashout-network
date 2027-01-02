import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';

const library = '/CRASHØUT STUDIØ/00 — CRASHØUT NETWØRK/MUSIC';
const artist = 'CrashØut NetwØrk';
const playlists = [
  { id: 'folded', title: 'FØlded' },
  { id: 'crashout-network', title: 'CrashØut NetwØrk' }
];
const [directory, mode, location] = process.argv.slice(2);
if (!directory || (mode && (mode !== '--source' || !location))) {
  throw Error('Usage: node scripts/import-fm.mjs OUTPUT [--source VERIFIED_DOWNLOAD_DIRECTORY]');
}
const output = resolve(directory);
const mediaOnly = join(output, 'media-check');
const release = join(output, 'release');
if (existsSync(mediaOnly) || existsSync(release)) throw Error('Use a fresh output directory.');
const source = mode ? resolve(location) : null;
const namespace = process.env.DROPBOX_NAMESPACE_ID;
const accessToken = process.env.DROPBOX_ACCESS_TOKEN;
if (!source && !accessToken) throw Error('Set DROPBOX_ACCESS_TOKEN with files.metadata.read and files.content.read.');

function sha(bytes) { return createHash('sha256').update(bytes).digest('hex'); }
function dropboxHash(bytes) {
  const result = createHash('sha256');
  const chunkSize = 4 * 1024 * 1024;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    result.update(createHash('sha256').update(bytes.subarray(offset, offset + chunkSize)).digest());
  }
  return result.digest('hex');
}

async function dropbox(endpoint, { content = false, body }) {
  const host = content ? 'content.dropboxapi.com' : 'api.dropboxapi.com';
  const headers = { Authorization: `Bearer ${accessToken}` };
  if (namespace) headers['Dropbox-API-Path-Root'] = JSON.stringify({ '.tag': 'namespace_id', namespace_id: namespace });
  if (content) headers['Dropbox-API-Arg'] = JSON.stringify(body);
  else headers['Content-Type'] = 'application/json';
  const response = await fetch(`https://${host}/2/files/${endpoint}`, {
    method: 'POST', headers, body: content ? undefined : JSON.stringify(body)
  });
  if (!response.ok) throw Error(`Dropbox ${endpoint} failed (HTTP ${response.status}). Check the token scopes and folder access.`);
  return content ? Buffer.from(await response.arrayBuffer()) : response.json();
}

async function entries(folder) {
  if (source) return JSON.parse(await readFile(join(source, 'entries.json'), 'utf8')).filter(item => item.folder === folder);
  let page = await dropbox('list_folder', { body: { path: `${library}/${folder}`, recursive: false } });
  const items = [...page.entries];
  while (page.has_more) {
    page = await dropbox('list_folder/continue', { body: { cursor: page.cursor } });
    items.push(...page.entries);
  }
  return items.filter(item => item['.tag'] === 'file');
}

function title(file) {
  const stem = file.name.normalize('NFC').trim().replace(/\s*\.mp3$/i, '');
  const name = stem.replace(/\s*[-–—]\s*CrashØut NetwØrk\s*$/iu, '').trim().replace(/\s+/gu, ' ');
  if (!name) throw Error(`Missing display title for ${file.name}`);
  return name;
}

const assets = new Map();
const tracks = new Map();
const listed = [];
for (const playlist of playlists) {
  const files = (await entries(playlist.title)).filter(file => /\.mp3$/i.test(file.name.trim()));
  files.sort((a, b) => title(a).localeCompare(title(b), 'en') || a.id.localeCompare(b.id));
  if (!files.length) throw Error(`No MP3s in ${playlist.title}`);
  const ids = new Set();
  const contents = new Set();
  for (const file of files) {
    const id = `fm-${sha(file.id).slice(0, 24)}`;
    if (ids.has(id) || contents.has(file.content_hash)) continue;
    if (!assets.has(file.content_hash)) {
      const bytes = source ? await readFile(join(source, file.id.slice(3) + '.mp3')) :
        await dropbox('download', { content: true, body: { path: file.id } });
      if (file.size !== bytes.length || dropboxHash(bytes) !== file.content_hash) throw Error(`Source changed during import: ${file.name}`);
      if (bytes.length > 25 * 1024 * 1024) throw Error(`Pages accepts up to 25 MiB per file: ${file.name}`);
      const url = `/media/${file.content_hash}.mp3`;
      const target = join(mediaOnly, url);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
      const stream = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0',
        '-show_entries', 'stream=codec_name:format=duration', '-of', 'json', target], { encoding: 'utf8' }));
      const duration = Number(stream.format?.duration);
      if (stream.streams?.[0]?.codec_name !== 'mp3' || !(duration > 0)) throw Error(`Invalid MP3: ${file.name}`);
      assets.set(file.content_hash, { url, bytes: file.size, duration, sha256: sha(bytes) });
    }
    const asset = assets.get(file.content_hash);
    tracks.set(id, { id, title: title(file), creator: artist, kind: 'track',
      duration: asset.duration, sources: [{ url: asset.url, type: 'audio/mpeg' }] });
    ids.add(id);
    contents.add(file.content_hash);
  }
  listed.push({ ...playlist, tracks: [...ids] });
}

await mkdir(join(release, 'station'), { recursive: true });
await mkdir(join(release, 'media'), { recursive: true });
for (const asset of assets.values()) await copyFile(join(mediaOnly, asset.url), join(release, asset.url));
for (const folder of [mediaOnly, release]) {
  for (const name of ['_headers', '_routes.json']) {
    await copyFile(new URL('../fm/' + name, import.meta.url), join(folder, name));
  }
  const sizes = Object.fromEntries([...assets.values()].map(asset => [asset.url, asset.bytes]));
  const worker = await readFile(new URL('../fm/_worker.js', import.meta.url), 'utf8');
  await writeFile(join(folder, '_worker.js'), worker.replace('/* FM_MEDIA_SIZES */ {}', JSON.stringify(sizes)));
  await writeFile(join(folder, '404.html'), 'Not found\n');
}
await writeFile(join(output, 'assets.json'), JSON.stringify([...assets.values()], null, 2) + '\n');
await writeFile(join(release, 'station/manifest.json'),
  JSON.stringify({ version: 1, tracks: [...tracks.values()], playlists: listed }, null, 2) + '\n');
console.log(listed.map(item => `${item.title} (${item.tracks.length})`).join(' · '));
