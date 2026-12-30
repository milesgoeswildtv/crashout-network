import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Shape,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft } from '../surfaces.mjs';

export function material(name,color,roughness=.53,metalness=.02) {
  return new MeshStandardMaterial({name,color,roughness,metalness});
}
export function palette(look) {
  const [fabric,panels,accent,trim,skin,ink]=look.colors;
  return {shell:material('Outer shell',fabric,.67),panel:material('Contrast panel',panels,.67),
    accent:material('Inset enamel',accent,.32,.08),metal:material('Cast hardware',trim,.30,.73),
    face:material('Cast vinyl',skin,.43),ink:material('Dark lacquer',ink,.26,.10),
    light:material('Ivory enamel','#f2e4c9',.38), sole:material('Outsole','#27242a',.85)};
}
const sphere=new SphereGeometry(1,16,12);
function place(g,mat,geo,pos,rot=[0,0,0]) {
  const mesh=new Mesh(geo,mat);mesh.position.fromArray(pos);mesh.rotation.set(...rot);g.add(mesh);return mesh;
}
export function oval(g,m,pos,radii,rot){return place(g,m,sphere.clone().scale(...radii),pos,rot)}
export function block(g,m,pos,size,r=.008,rot){return place(g,m,r?new RoundedBoxGeometry(...size,1,Math.min(r,Math.min(...size)*.45)):new BoxGeometry(...size),pos,rot)}
export function ring(g,m,pos,r,t,scale=[1,1,1],rot=[0,0,0]){return place(g,m,new TorusGeometry(r,t,6,24).scale(...scale),pos,rot)}
export function disc(g,m,pos,r,depth,scale=[1,1,1],rot=[Math.PI/2,0,0]){
  return place(g,m,new CylinderGeometry(r,r,depth,24).scale(...scale),pos,rot);
}
export function line(g,m,points,r=.005) {
  const v=points.map(p=>new Vector3(...p));
  const geom=new TubeGeometry(new CatmullRomCurve3(v),Math.max(4,points.length*3),r,5,false);
  return place(g,m,geom,[0,0,0]);
}
export function panel(g,m,pos,outline,depth=.012,rot=[0,0,0]){
  const shape=new Shape();shape.moveTo(...outline[0]);for(const pt of outline.slice(1))shape.lineTo(...pt);shape.closePath();
  return place(g,m,new ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:4}),pos,rot);
}
export function cloth(g,m,levels,square=.82,folds=.035){
  return loft(g,m,levels,{steps:16,axial:2,squareness:square,folds,shade:.08});
}
export function finish(g){
  const passes=new Map();
  for(const mesh of [...g.children]){
    mesh.updateMatrix();
    const geo=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrix);
    for(const key of Object.keys(geo.attributes))if(key!=='position'&&key!=='normal')geo.deleteAttribute(key);
    if(!passes.has(mesh.material))passes.set(mesh.material,[]);
    passes.get(mesh.material).push(geo);g.remove(mesh);
    mesh.geometry.dispose();
  }
  for(const [m,parts] of passes){
    const joined=mergeGeometries(parts);g.add(new Mesh(mergeVertices(joined),m));joined.dispose();parts.forEach(p=>p.dispose());
  }
}
export function joint(name){const g=new Group();g.name=name;g.userData.segment=name;return g}
export function pip(g,m,x,y,z,r=.012){oval(g,m,[x,y,z],[r,r,.004]);}
export function die(g,p,pos,size,angle=0){
  block(g,p.light,pos,[size,size,size*.73],size*.095,[0,0,angle]);
  for(const [x,y] of [[0,0],[-1,1],[1,-1]]){
    const dx=x*size*.25,dy=y*size*.25;
    pip(g,p.ink,pos[0]+dx*Math.cos(angle)-dy*Math.sin(angle),pos[1]+dx*Math.sin(angle)+dy*Math.cos(angle),pos[2]+size*.37,size*.083);
  }
}
export function wheel(g,p,x,y,z,r){
  disc(g,p.metal,[x,y,z],r,.030);disc(g,p.ink,[x,y,z+.018],r*.92,.016);
  for(let i=0;i<18;i++){
    const a=i*Math.PI/9;
    block(g,i===0?p.accent:i%2?p.shell:p.panel,[x+Math.sin(a)*r*.77,y+Math.cos(a)*r*.77,z+.034],[r*.217,r*.27,.013],.002,[0,0,-a]);
  }
  ring(g,p.metal,[x,y,z+.039],r*.58,.005);disc(g,p.panel,[x,y,z+.038],r*.52,.014);
  pip(g,p.light,x+r*.67,y+r*.35,z+.046,r*.085);
}
