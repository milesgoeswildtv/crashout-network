import {
  CapsuleGeometry, CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshStandardMaterial,
  SphereGeometry, TubeGeometry, Vector3, type Object3D,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

type XYZ = [number, number, number];
type Material = MeshStandardMaterial;
const up = new Vector3(0, 1, 0);
const material = (color: string, roughness = .66, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness });

function add<T extends Object3D>(parent: Group, item: T, at: XYZ) {
  item.position.set(...at);
  parent.add(item);
  return item;
}
function pad(parent: Group, size: XYZ, at: XYZ, surface: Material, radius = .025) {
  return add(parent, new Mesh(new RoundedBoxGeometry(...size, 2, radius), surface), at);
}
function rod(parent: Group, from: XYZ, to: XYZ, radius: number, surface: Material, endRadius = radius) {
  const start = new Vector3(...from);
  const end = new Vector3(...to);
  const line = end.clone().sub(start);
  const mesh = new Mesh(new CylinderGeometry(endRadius, radius, line.length(), 8), surface);
  mesh.position.copy(start).lerp(end, .5);
  mesh.quaternion.setFromUnitVectors(up, line.normalize());
  parent.add(mesh);
  return mesh;
}
function seam(parent: Group, coordinates: XYZ[], radius: number, surface: Material) {
  const line = new CatmullRomCurve3(coordinates.map(p => new Vector3(...p)));
  parent.add(new Mesh(new TubeGeometry(line, coordinates.length * 3, radius, 5, false), surface));
}
function bulb(parent: Group, at: XYZ, radius: number, surface: Material, scale: XYZ = [1, 1, 1]) {
  const mesh = add(parent, new Mesh(new SphereGeometry(radius, 12, 8), surface), at);
  mesh.scale.set(...scale);
  return mesh;
}

function officeChair() {
  const chair = new Group();
  const hardware = material('#534d49', .38, .72);
  const plastic = material('#222226', .53, .14);
  const leather = material('#382226', .57);
  const piping = material('#765346', .66);
  chair.name = 'Office chair';
  pad(chair, [.84, .13, .73], [0, .453, .02], leather, .055);
  pad(chair, [.73, .065, .61], [0, .37, .02], plastic);
  seam(chair, [[-.38,.476,.30],[-.28,.502,.358],[0,.504,.378],[.28,.502,.358],[.38,.476,.30]], .009, piping);
  const back = pad(chair, [.72, .61, .15], [0, .86, -.378], leather, .062);
  back.rotation.x = -.13;
  pad(chair, [.55, .18, .05], [0, .72, -.298], leather, .024).rotation.x = -.13;
  rod(chair, [0,.32,-.26],[0,.8,-.45], .037, hardware);
  rod(chair, [0,.11,0],[0,.34,0], .051, plastic, .045);
  rod(chair, [0,.25,0],[0,.39,0], .032, hardware);
  for (const side of [-1, 1]) {
    const x = side * .455;
    rod(chair, [x,.38,-.17],[x,.67,-.2], .023, hardware);
    pad(chair, [.092,.057,.41], [x,.682,-.075], plastic);
  }
  for (let index = 0; index < 5; index++) {
    const angle = index * Math.PI * 2 / 5 + .5;
    const x = Math.sin(angle) * .43, z = Math.cos(angle) * .43;
    rod(chair, [0,.12,0],[x,.064,z], .029, plastic);
    const wheel = new Mesh(new CylinderGeometry(.05,.05,.062,14), plastic);
    wheel.rotation.set(Math.PI / 2, 0, angle);
    add(chair,wheel,[x,.05,z]);
  }
  return { object: chair, seatY: .518 };
}

function lawnChair() {
  const chair = new Group();
  const front = add(chair,new Group(),[0,.274,0]);
  front.name = 'Front folding frame';
  const metal = material('#837964', .49, .57);
  const green = material('#646c47', .92);
  const welt = material('#a59b5d', .88);
  const rubber = material('#262426');
  chair.name = 'Folding lawn chair';
  for (const x of [-.38, .38]) {
    rod(front,[x,-.245,.285],[x,.306,-.26],.024,metal);
    rod(chair,[x,.029,-.4],[x,.52,.28],.024,metal);
    rod(chair,[x,.49,-.28],[x,1.01,-.43],.022,metal);
    rod(chair,[x,.52,.28],[x,.53,-.275],.023,metal);
    rod(chair,[x,.61,.21],[x,.74,-.33],.027,metal);
    bulb(chair,[x,.285,-.004],.032,metal);
    pad(front,[.071,.042,.074],[x,-.253,.285],rubber,.016);
    pad(chair,[.071,.042,.074],[x,.021,-.4],rubber,.016);
  }
  rod(chair,[-.38,.52,.27],[.38,.52,.27],.021,metal);
  rod(chair,[-.38,1.01,-.43],[.38,1.01,-.43],.022,metal);
  pad(chair,[.72,.034,.56],[0,.493,.001],green,.025);
  pad(chair,[.72,.48,.037],[0,.774,-.351],green,.026).rotation.x = -.31;
  for (const side of [-1,1]) {
    pad(chair,[.014,.032,.52],[side * .336,.502,.006],welt,.007);
    pad(chair,[.014,.44,.016],[side * .336,.773,-.324],welt,.007).rotation.x = -.31;
  }
  return { object: chair, seatY: .51 };
}

function couch() {
  const couch = new Group();
  const leather = material('#543236', .82);
  const cushion = material('#69444a', .83);
  const stitching = material('#9d7170', .83);
  const dark = material('#242223', .54);
  const brass = material('#87704c', .4, .6);
  couch.name = 'Couch';
  pad(couch,[2.55,.29,.94],[0,.304,-.005],leather,.095);
  pad(couch,[2.51,.53,.25],[0,.746,-.425],leather,.091).rotation.x = -.1;
  for (const side of [-1,1]) {
    pad(couch,[1.034,.15,.71],[side * .521,.5,.078],cushion,.063);
    pad(couch,[1.03,.38,.15],[side * .52,.741,-.328],cushion,.058).rotation.x = -.1;
    pad(couch,[.239,.4,.94],[side * 1.16,.55,0],leather,.081);
    seam(couch, [
      [side * .053,.538,.386],[side * .14,.532,.429],[side * .53,.532,.436],
      [side * .95,.532,.416],[side * 1.003,.538,.355],
    ], .009, stitching);
    for (const z of [-.34,.3]) pad(couch,[.12,.18,.13],[side * 1.06,.086,z],dark,.014);
    for (let i = 0; i < 10; i++) bulb(couch,[side * (.97+i*.026),.49,.444],.012,brass);
  }
  const pillow = pad(couch,[.43,.22,.35],[-.88,.651,-.05],material('#594d42',.93),.07);
  pillow.rotation.y = .25;
  return { object: couch, seatY: .575 };
}

export const furniture = { 'office-menace': officeChair, 'wrong-chair': lawnChair, 'couch-coma': couch };

export function phone() {
  const object = new Group();
  object.name = 'Phone';
  const caseMaterial = material('#201f22',.51);
  const rim = material('#6f5c50',.38,.55);
  const glass = new MeshStandardMaterial({ color:'#749393', emissive:'#213e43', emissiveIntensity:.5, roughness:.22 });
  pad(object,[.091,.173,.025],[0,0,0],rim,.013);
  pad(object,[.084,.165,.025],[0,0,.002],caseMaterial,.011);
  pad(object,[.072,.143,.007],[0,.002,.017],glass,.009);
  pad(object,[.025,.006,.009],[0,.064,.02],caseMaterial,.003);
  pad(object,[.006,.033,.013],[.046,.041,.002],rim,.003);
  pad(object,[.034,.038,.008],[-.019,.049,-.016],caseMaterial,.006);
  bulb(object,[-.024,.055,-.023],.009,rim,[1,1,.5]);
  bulb(object,[-.014,.042,-.022],.006,caseMaterial,[1,1,.5]);
  return object;
}

export function remote() {
  const object = new Group();
  object.name = 'Remote';
  const shell = material('#2b2526',.47);
  const rubber = material('#5c5257',.86);
  const power = material('#b8553d',.78);
  pad(object,[.052,.154,.033],[0,0,0],shell,.007);
  pad(object,[.018,.015,.009],[0,.056,.019],power,.003);
  for (let row=0; row<4; row++) for (const x of [-.012,.012]) {
    pad(object,[.012,.013,.006],[x,.028-row*.022,.019],rubber,.003);
  }
  return object;
}

export type HandStyle = 'glove' | 'possum' | 'root';

export function gestureHand(style: HandStyle, left: boolean) {
  // Palm and fingers are one pose-specific FX attachment on a shared hand bone.
  const hand = new Group();
  hand.name = 'Middle-finger gesture hand';
  const palette = {
    glove: ['#49372c','#96765b','#302722'],
    possum: ['#463d3c','#b8a894','#342c2e'],
    root: ['#b5a183','#ded1ab','#898059'],
  }[style];
  const skin = material(palette[0], .86);
  const accent = material(palette[1], .67);
  const seamColor = material(palette[2], .8);
  const side = left ? 1 : -1;
  bulb(hand,[0,-.066,0],1,skin,[.074,.092,.044]);
  bulb(hand,[0,-.009,0],1,skin,[.052,.026,.04]);
  if (style === 'glove') {
    pad(hand,[.1,.035,.084],[0,-.012,0],seamColor,.015);
    seam(hand,[[-.051,-.014,.03],[0,-.016,.045],[.051,-.014,.03]],.003,accent);
  }
  const tip = (x: number, y: number, z: number, length: number) => {
    const mesh = add(hand, new Mesh(new CapsuleGeometry(.011, length, 4, 8), accent), [x,y,z]);
    mesh.rotation.x = -.14;
  };
  rod(hand,[0,-.115,-.005],[-.004,-.203,.005],.022,skin,.019);
  bulb(hand,[-.004,-.202,.005],.019,skin);
  rod(hand,[-.004,-.2,.005],[-.008,-.264,.011],.019,skin,.013);
  bulb(hand,[-.008,-.263,.011],.013,skin);
  tip(-.008,-.259,.022,style === 'possum' ? .024 : .009);
  for (const [x,y] of [[side*.035,-.14],[-side*.034,-.135],[-side*.061,-.111]]) {
    seam(hand, [[x,y+.048,-.007],[x,y-.006,.002],[x,y-.008,.037],[x,y+.021,.043]], .018, skin);
    bulb(hand,[x,y+.021,.041],.016,skin);
  }
  seam(hand,[[side*.031,-.041,.012],[side*.077,-.063,.027],[side*.068,-.091,.049],[side*.041,-.108,.052]],.019,skin);
  if (style === 'root') {
    seam(hand,[[side*.039,-.017,.035],[side*.009,-.075,.046],[-.009,-.121,.033],[-.004,-.201,.023]],.004,seamColor);
  }
  if (style === 'possum') {
    for (const x of [-.041, 0, .041]) bulb(hand,[x,-.087,-.035],.023,seamColor,[.66,1.2,.49]);
  }
  return hand;
}

export function disposeProps(objects: Object3D[]) {
  const geometry = new Set<Mesh['geometry']>();
  const materials = new Set<Material>();
  for (const object of objects) {
    object.removeFromParent();
    object.traverse(part => {
      if (!(part instanceof Mesh)) return;
      geometry.add(part.geometry);
      for (const surface of Array.isArray(part.material) ? part.material : [part.material]) materials.add(surface);
    });
  }
  geometry.forEach(value => value.dispose());
  materials.forEach(value => value.dispose());
}
