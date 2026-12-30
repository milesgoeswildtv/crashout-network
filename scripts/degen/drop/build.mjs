import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { looks } from './looks.mjs';
import { bodyModel } from './body.mjs';
const standard=JSON.parse(await readFile('src/degen/standard.json','utf8'));
const catalog=JSON.parse(await readFile('src/degen/catalog.json','utf8'));
if (!globalThis.FileReader) globalThis.FileReader=class {
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}
};
const exporter=new GLTFExporter();
await mkdir('public/assets/degen/v4',{recursive:true});
for(const item of catalog.items.filter(item=>item.assetVersion===4)){
  const model=bodyModel(item,looks[item.collection],standard);
  const bytes=new Uint8Array(await exporter.parseAsync(model,{binary:true}));
  if(bytes.byteLength>384*1024)throw Error(item.id+' exceeds 384 KiB: '+bytes.byteLength);
  await writeFile('public'+item.model,bytes);
}
