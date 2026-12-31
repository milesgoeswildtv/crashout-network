import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function applyAssetVersions(catalog) {
  let versions;
  try {
    versions = JSON.parse(await readFile('src/degen/asset-versions.json', 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return catalog;
    throw error;
  }
  const items = new Map(catalog.items.map(item => [item.id, item]));
  for (const [id, version] of Object.entries(versions)) {
    const item = items.get(id);
    assert(item?.kind === 'primary' && item.unlock === 'exchange' &&
      Number.isSafeInteger(version) && version >= 5 && version > item.assetVersion && version <= 999,
    'Invalid versioned Exchange override for ' + id);
    const path = '/assets/degen/v' + version + '/' + id;
    item.assetVersion = version;
    item.model = path + '.glb';
    item.preview = path + '.webp';
  }
  return catalog;
}
