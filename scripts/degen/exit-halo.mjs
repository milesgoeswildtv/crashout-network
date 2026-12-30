// Portable edition of the first crown accessory from the Exchange drop.
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry,
  Group, Mesh, MeshStandardMaterial, Shape, TubeGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const halo = {
  id: 'drop-head-exit-sign-halo', name: 'Exit Sign Halo', collection: 'street-icons', kind: 'accessory', slot: 'head',
  rarity: 'degen', tier: 'Ø', description: 'A chipped green EXIT arch on twin brass brackets. Frosted tubes trace the lettering.',
  model: '/assets/degen/v3/drop-head-exit-sign-halo.glb', preview: '/assets/degen/v3/drop-head-exit-sign-halo.webp',
  rig: 'degen-rigid-v1', profile: 'street', assetVersion: 3, materials: 'embedded-pbr', unlock: 'exchange',
  category: 'head-crown', socket: 'crown', fit: 'universal', offset: [0,0,0], excludes: [],
};

export function exitHalo() {
  const enamel = new MeshStandardMaterial({ name:'Bottle-green enamel', color:0x065943, metalness:.34, roughness:.29 });
  const brass = new MeshStandardMaterial({ name:'Brushed brass', color:0xcb9662, metalness:.78, roughness:.30 });
  const rubber = new MeshStandardMaterial({ name:'Graphite gasket', color:0x24262b, roughness:.76 });
  const glass = new MeshStandardMaterial({ name:'Frosted mint tubing', color:0xdcffe2, emissive:0x73eda9, emissiveIntensity:.42, roughness:.25 });
  const buckets = new Map();
  function add(geometry, material, x=0,y=0,z=0, rotation=0) {
    const raw = geometry.index ? geometry.toNonIndexed() : geometry;
    raw.rotateZ(rotation).translate(x,y,z);
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(raw);
  }
  function rod(points, radius, material) {
    const curve = new CatmullRomCurve3(points.map(p=>new Vector3(...p)));
    add(new TubeGeometry(curve, Math.max(4,points.length*3),radius,6,false), material);
  }
  // The rounded mounting feet extend into the crown on all three existing head sculpts.
  for (const side of [-1,1]) {
    add(new RoundedBoxGeometry(.084,.040,.085,2,.010), rubber, side*.102,-.060,0);
    rod([[side*.104,-.072,0],[side*.106,.015,-.008],[side*.150,.080,-.026],[side*.150,.157,-.030]],.012,brass);
    add(new BoxGeometry(.063,.048,.021), brass,side*.145,.131,-.037);
  }
  // Bevelled asymmetric sign, with a small stepped chip at the right corner.
  const plate = new Shape();
  plate.moveTo(-.243,.132); plate.lineTo(.239,.132); plate.quadraticCurveTo(.260,.132,.260,.150);
  plate.lineTo(.260,.208); plate.lineTo(.241,.214); plate.lineTo(.252,.226);
  plate.quadraticCurveTo(.165,.301,0,.302); plate.quadraticCurveTo(-.166,.302,-.250,.249);
  plate.quadraticCurveTo(-.263,.242,-.263,.224); plate.lineTo(-.263,.150); plate.quadraticCurveTo(-.263,.132,-.243,.132);
  add(new ExtrudeGeometry(plate,{depth:.025,bevelEnabled:true,bevelSegments:2,steps:1,bevelThickness:.004,bevelSize:.004,curveSegments:9}),enamel,0,0,-.017);
  rod([[-.244,.238,.013],[-.168,.270,.013],[0,.289,.013],[.151,.272,.013],[.226,.244,.013]],.0037,brass);
  rod([[-.236,.145,.013],[-.14,.145,.013],[0,.145,.013],[.229,.145,.013]],.0037,brass);
  // Each straight tube has a distinct end, like a fabricated sign rather than a texture.
  const glyphs = [
    [[0,0,0,1],[0,1,.60,1],[0,.52,.47,.52],[0,0,.60,0]],
    [[0,0,.65,1],[0,1,.65,0]],
    [[0,1,.52,1],[.26,0,.26,1],[0,0,.52,0]],
    [[0,1,.68,1],[.34,0,.34,1]],
  ];
  glyphs.forEach((strokes,i)=>strokes.forEach(([x1,y1,x2,y2])=>{
    const x=-.172+i*.092, y=.165;
    rod([[x+x1*.090,y+y1*.077,.020],[x+x2*.090,y+y2*.077,.020]],.0057,glass);
  }));
  for (const x of [-.232,.232]) for (const y of [.156,.222]) {
    const screw = new CylinderGeometry(.007,.007,.005,10); screw.rotateX(Math.PI/2);
    add(screw,brass,x,y,.014); add(new BoxGeometry(.009,.0018,.001),rubber,x,y,.017,.36);
  }
  // Riveted rear panel reads as a separate stamped cover when viewed from behind.
  add(new RoundedBoxGeometry(.40,.078,.009,2,.007),rubber,0,.197,-.025);
  for (const x of [-.17,-.13,-.09,.09,.13,.17]) add(new BoxGeometry(.006,.032,.004),brass,x,.198,-.030);
  const root=new Group(); root.name=halo.id;
  const segment=new Group(); segment.name='crown-accessory'; segment.userData.segment='accessory'; root.add(segment);
  for (const [material, geometries] of buckets) {
    segment.add(new Mesh(mergeVertices(mergeGeometries(geometries,false)),material));
  }
  return root;
}

export async function writeHalo() {
  if (!globalThis.FileReader) globalThis.FileReader=class {
    async readAsArrayBuffer(blob) { this.result=await blob.arrayBuffer(); this.onloadend?.(); }
  };
  const glb=await new GLTFExporter().parseAsync(exitHalo(),{binary:true});
  await mkdir('public/assets/degen/v3',{recursive:true});
  await writeFile('public'+halo.model,new Uint8Array(glb));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await writeHalo();
