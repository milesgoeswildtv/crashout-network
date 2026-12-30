import { readFileSync } from 'node:fs';
import { looks } from './looks.mjs';

// The authoring CSV uses standard quoting and has one record per line.
function columns(line) {
  return [...line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)].map(match => {
    const value=match[1];
    return value.startsWith('"') ? value.slice(1,-1).replaceAll('""','"') : value;
  });
}
const lines=readFileSync(new URL('../../../docs/deoen-exchange-drop-01.csv',import.meta.url),'utf8').trimEnd().split(/\r?\n/);
const headers=columns(lines.shift());
export const plans=lines.map(line => Object.fromEntries(columns(line).map((value,index)=>[headers[index],value])));
export const slug = value => value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'');
const grades={'Ð':'common',A:'rare','Ø':'degen'};
const root='/assets/degen/v4/';
const mounts={
  head:['crown','head',[0,.65,0]], arms:['wrist','hand.R',[0,.025,0]],
  torso:['back','torso',[0,.34,-.18]], legs:['thigh','thigh.L',[.115,-.16,.03]], feet:['ankle','foot.R',[-.07,-.015,.063]],
};

export function appendDrop(catalog, standard) {
  for (const [key,look] of Object.entries(looks)) {
    const plan=plans.find(row=>row.kind==='Set' && slug(row.name)===key);
    const members=plan.bundle_members.split('|').map(sku=>plans.find(row=>row.sku===sku));
    const set={id:key,name:plan.name,number:String(catalog.collections.length+1).padStart(2,'0'),
      character:members[0].name,color:look.colors[2],description:plan.art_brief,rarity:grades[plan.tier],
      poster:root+key+'.webp',basePoster:root+key+'.webp',setItems:[]};
    for (const row of members) {
      const slot=row.slot.toLowerCase(), id=row.sku.slice(6).toLowerCase();
      const [mount,bone,position]=mounts[slot];
      catalog.items.push({id,name:row.name,collection:key,kind:'primary',slot,rarity:set.rarity,tier:row.tier,
        description:row.art_brief,model:root+id+'.glb',preview:root+id+'.webp',rig:standard.rig,profile:look.profile,
        assetVersion:4,materials:'embedded-pbr',unlock:'exchange',sockets:[{id:mount,bone,position,fit:slot==='head'?key:'universal'}]});
      set.setItems.push(id);
    }
    catalog.collections.push(set);
  }
  return catalog;
}
