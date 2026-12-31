import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createCatalog } from '../catalog.mjs';
import { looks } from './looks.mjs';
import { bodyModel } from './body.mjs';
import { wardrobeDetails } from './styling.mjs';
import { accessoryModel } from './accessories.mjs';
const standard=JSON.parse(await readFile('src/degen/standard.json','utf8'));
const catalog = createCatalog(standard);
if (!globalThis.FileReader) globalThis.FileReader=class {
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}
};
const exporter=new GLTFExporter();
await mkdir('public/assets/degen/v4',{recursive:true});
for(const item of catalog.items.filter(item=>item.assetVersion===4)){
  const look=looks[item.collection];
  const model=item.kind==='accessory' ? accessoryModel(item) :
    bodyModel(item,look,standard,['coat','vest','oracle'].includes(look.cut)?undefined:wardrobeDetails);
  const bytes=new Uint8Array(await exporter.parseAsync(model,{binary:true}));
  if(bytes.byteLength>384*1024)throw Error(item.id+' exceeds 384 KiB: '+bytes.byteLength);
  const destination='public'+item.model, temporary=destination+'.'+process.pid+'.tmp';
  await writeFile(temporary,bytes);
  await rename(temporary,destination);
}
