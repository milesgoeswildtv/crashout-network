import { readFile, writeFile } from 'node:fs/promises';
import { applyAssetVersions } from '../asset-versions.mjs';
import { createCatalog } from '../catalog.mjs';
const catalog = await applyAssetVersions(createCatalog(JSON.parse(await readFile('src/degen/standard.json','utf8'))));
await writeFile('src/degen/catalog.json',JSON.stringify(catalog,null,2)+'\n');
const portraits=Object.fromEntries(catalog.items.filter(i=>i.kind==='primary'&&i.slot==='head').map(i=>[i.id,{name:i.name,preview:i.preview}]));
await writeFile('src/degen/portraits.json',JSON.stringify(portraits,null,2)+'\n');
