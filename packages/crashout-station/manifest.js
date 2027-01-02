export const STATION_NAME = 'CrashØut FM';
export const stationManifestUrl = 'https://crashout-fm.pages.dev/station/manifest.json';

const identifier = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const kinds = new Set(['track', 'announcement', 'interlude']);
const formats = new Set(['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/opus', 'audio/wav', 'audio/flac', 'audio/webm']);

function catalogError(message) {
  throw new Error(`${STATION_NAME}: ${message}`);
}

export function stationAssetUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) catalogError('Invalid asset URL.');
  const url = new URL(value, base);
  const development = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !development) || url.username || url.password) catalogError('Use a public HTTPS asset URL.');
  return url.href;
}

function field(value, label, required = false) {
  const text = typeof value === 'string' ? value.trim().slice(0, 160) : '';
  if (required && !text) catalogError(`Missing ${label}.`);
  return text;
}

export function parseManifest(document, baseUrl) {
  if (document?.version !== 1 || !Array.isArray(document.tracks) || !Array.isArray(document.playlists)) {
    catalogError('Expected a version 1 catalog with tracks and playlists.');
  }

  const library = new Map();
  for (const item of document.tracks) {
    if (typeof item?.id !== 'string' || !identifier.test(item.id) || library.has(item.id)) catalogError('Track IDs must be valid and unique.');
    if (!Array.isArray(item.sources) || !item.sources.length) catalogError(`Track ${item.id} needs a source.`);
    const sources = item.sources.map(source => {
      if (!formats.has(source?.type)) catalogError(`Track ${item.id} has an unsupported audio type.`);
      return { url: stationAssetUrl(source.url, baseUrl), type: source.type };
    });
    const kind = item.kind ?? 'track';
    if (!kinds.has(kind)) catalogError(`Track ${item.id} has an invalid kind.`);
    library.set(item.id, {
      id: item.id, title: field(item.title, 'track title', true), creator: field(item.creator, 'creator'),
      program: field(item.program, 'program'), kind,
      categories: Array.isArray(item.categories) ? item.categories.map(category => field(category, 'category')).filter(Boolean) : [],
      duration: Number.isFinite(item.duration) && item.duration > 0 ? item.duration : null,
      artwork: item.artwork ? stationAssetUrl(item.artwork, baseUrl) : null,
      enabled: item.enabled !== false, sources
    });
  }

  const playlistIds = new Set();
  const playlists = document.playlists.map(item => {
    if (typeof item?.id !== 'string' || !identifier.test(item.id) || playlistIds.has(item.id) || !Array.isArray(item.tracks)) {
      catalogError('Playlist IDs must be unique and include an ordered track list.');
    }
    playlistIds.add(item.id);
    const tracks = item.tracks.map(id => {
      if (!library.has(id)) catalogError(`Playlist ${item.id} references unknown track ${id}.`);
      return library.get(id);
    }).filter(track => track.enabled);
    return { id: item.id, title: field(item.title, 'playlist title', true), tracks };
  });
  if (document.defaultPlaylist != null && !playlistIds.has(document.defaultPlaylist)) catalogError('Unknown default playlist.');
  return { playlists, defaultPlaylist: document.defaultPlaylist ?? null };
}
