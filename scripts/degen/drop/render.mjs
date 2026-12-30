import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { spawnSync } from 'node:child_process';
const catalog=JSON.parse(await readFile('src/degen/catalog.json','utf8'));
const opening=['coat-check','loaded-dice','house-always-wins'];
const wave=process.argv[2]??'opening';
const pieces=catalog.items.filter(item=>item.assetVersion===4 && opening.includes(item.collection)===(wave==='opening'));
const sets=catalog.collections.filter(set=>pieces.some(item=>item.collection===set.id));
const browser=await chromium.launch({executablePath:process.env.ASSET08_CHROMIUM,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage();
page.setDefaultTimeout(0);
const webp=(url,path)=>{
  const png=Buffer.from(url.split(',')[1],'base64');
  const result=spawnSync('convert',['png:-','-quality','89',path],{input:png});
  if(result.status!==0)throw Error('Render export failed: '+path);
};
try{
  await page.goto((process.env.DEGEN_RENDER_URL??'http://127.0.0.1:3199')+'/scripts/degen/render.html');
  await page.waitForFunction(()=>window.degenRender,undefined,{timeout:60000});
  for(const item of process.argv.includes('--fit-only')?[]:pieces){
    webp(await page.evaluate(x=>window.degenRender(x),{id:item.id,size:256,angle:['back','heel'].includes(item.socket)?2.80:.34}),'public'+item.preview);
    const fit=await page.evaluate(id=>window.degenFitTile(id),item.id);
    await writeFile('public'+item.preview.replace(/\.webp$/,'-fit.webp'),Buffer.from(fit.split(',')[1],'base64'));
  }
  for(const set of sets){
    if(!set.setItems.length||process.argv.includes('--fit-only')) continue;
    webp(await page.evaluate(collection=>window.degenRender({collection,size:560,angle:.25}),set.id),'public'+set.poster);
  }
  const dir=process.env.DEGEN_EVIDENCE??'test-results/drop';await mkdir(dir,{recursive:true});
  const tests=[...(wave==='opening'?[opening]:[]),undefined];
  for(const sample of tests){
    const result=await page.evaluate(ids=>window.degenMatrix(ids),sample);
    console.log(sample?'All opening combinations':'Catalog compatibility',JSON.stringify(result));
  }
  const groups=sets.filter(s=>s.setItems.length);
  for(let i=0;i<groups.length;i++){
    const selected=['head','arms','torso','legs','feet'].map((slot,k)=>{
      const s=groups[(i+k)%groups.length];
      return [slot,catalog.items.find(x=>x.slot===slot&&s.setItems.includes(x.id)).id];
    });
    for(const [pose,angle] of [['walk',.38],['sit',2.6],['wave',1.15]]){
      const url=await page.evaluate(x=>window.degenRender(x),{parts:Object.fromEntries(selected),pose,angle,time:.65,size:250});
      webp(url,dir+'/'+groups[i].id+'-'+pose+'.webp');
    }
  }
}finally{await browser.close()}
