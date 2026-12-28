import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const material = (color, metalness = 0, roughness = .73) => new T.MeshStandardMaterial({ color, metalness, roughness });
const ink = material('#101016'), thread = material('#28272e'), steel = material('#b7a9a0', .62, .43);
const ivory = material('#e5d5bd'), white = material('#fff3dc'), pink = material('#f25a78');
const acid = material('#c2e944'), violet = material('#8373ff'), rubber = material('#17171d');
const palettes = [
  { skin: ivory, coat: material('#29262c'), cloth: material('#343339'), patch: material('#494651'), sole: material('#c7bca5'), accent: acid },
  { skin: material('#c8906f'), coat: material('#322456'), cloth: material('#28273d'), patch: material('#413c67'), sole: material('#8b78ce'), accent: violet },
  { skin: material('#85aa39'), coat: material('#626d36'), cloth: material('#58544c'), patch: material('#766b59'), sole: material('#9c8d69'), accent: material('#f2a449') },
];
const vector = p => new T.Vector3(...p);

function add(group, geometry, mat, pos, rotation) {
  const mesh = new T.Mesh(geometry, mat);
  mesh.position.set(...pos);
  if (rotation) mesh.rotation.set(...rotation);
  group.add(mesh);
  return mesh;
}
function box(g, m, p, size, round = .018, rotation) {
  return add(g, new RoundedBoxGeometry(...size, Math.min(...size) < .045 ? 1 : 2, round), m, p, rotation);
}
function egg(g, m, p, size, rotation) {
  const detail = Math.max(...size) < .09 ? [12, 8] : [20, 14];
  const geometry = new T.SphereGeometry(1, ...detail);
  geometry.scale(...size);
  return add(g, geometry, m, p, rotation);
}
function tube(g, m, from, to, radius, taper = radius, sides = 12) {
  const a = vector(from), b = vector(to), d = b.clone().sub(a);
  const mesh = add(g, new T.CylinderGeometry(taper, radius, d.length(), sides), m, a.lerp(b, .5).toArray());
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
}
function ring(g, m, p, radius, thickness, rotation = [0, 0, 0]) {
  add(g, new T.TorusGeometry(radius, thickness, 8, 24), m, p, rotation);
}
function cross(g, m, [x, y, z], size, angle = .7) {
  box(g, m, [x, y, z], [size, size * .22, .015], .006, [0, 0, angle]);
  box(g, m, [x, y, z], [size, size * .22, .015], .006, [0, 0, angle + Math.PI / 2]);
}

function head(g, p, style) {
  tube(g, thread, [0, -.049, 0], [0, .095, 0], .091);
  if (style === 0) {
    egg(g, p.skin, [0, .37, 0], [.355, .278, .264]);
    box(g, p.skin, [0, .203, .022], [.485, .26, .385], .11);
    for (const side of [-1, 1]) {
      egg(g, ink, [side * .145, .381, .219], [.109, .113, .037], [0, side * .28, side * -.21]);
      egg(g, thread, [side * .138, .405, .246], [.074, .058, .017], [0, side * .18, 0]);
      egg(g, p.skin, [side * .304, .28, .062], [.052, .079, .058]);
      ring(g, steel, [side * .327, .219, .117], .028, .006, [0, side * .5, 0]);
      egg(g, material('#cdb59e'), [side * .211, .246, .181], [.034, .016, .02]);
    }
    egg(g, ink, [0, .282, .252], [.039, .035, .018]);
    box(g, ink, [0, .201, .218], [.325, .084, .033], .025);
    for (let i = -3; i <= 3; i++) {
      const x = i * .041;
      box(g, white, [x, .206 + Math.abs(i) * .004, .24 - i * i * .0017], [.034, .044, .021], .008, [0, i * .08, i * .052]);
    }
    cross(g, pink, [.123, .552, .183], .106);
    for (let i = 0; i < 4; i++) box(g, thread, [-.165 - i * .013, .512 + i * .006, .191 - i * .004], [.006, .033, .009], .002, [0, -.2, -.1]);
    return;
  }
  if (style === 1) {
    egg(g, p.skin, [0, .337, .024], [.249, .272, .215]);
    egg(g, p.skin, [0, .225, .099], [.177, .137, .153]);
    const hair = material('#322886'), highlight = material('#5a4cd0');
    egg(g, hair, [0, .47, -.041], [.278, .226, .222], [0, 0, -.14]);
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) * .075;
      tube(g, i % 2 ? hair : highlight, [x * .64, .55 + .04 * Math.cos(i), .107], [x + .08, .38 + i * .017, .216 - Math.abs(x) * .25], .086, .004, 5);
    }
    for (const side of [-1, 1]) {
      tube(g, hair, [side * .16, .515, -.015], [side * .27, .269, .055], .117, .016, 5);
      egg(g, ink, [side * .104, .342, .202], [.077, .032, .022], [0, side * .3, side * .18]);
      egg(g, white, [side * .105, .336, .213], [.054, .018, .019], [0, side * .28, side * .18]);
      egg(g, violet, [side * .082, .337, .23], [.017, .02, .011]);
      ring(g, steel, [side * .236, .239, .074], .031, .006);
    }
    egg(g, p.skin, [0, .289, .224], [.03, .042, .045]);
    box(g, ink, [.029, .218, .241], [.081, .013, .014], .004, [0, .12, .1]);
    return;
  }
  egg(g, p.skin, [0, .323, .01], [.335, .285, .247]);
  for (const side of [-1, 1]) {
    egg(g, p.skin, [side * .315, .37, -.005], [.22, .105, .092], [0, 0, side * .39]);
    egg(g, p.coat, [side * .388, .383, .06], [.123, .059, .026], [0, 0, side * .4]);
    egg(g, ink, [side * .134, .321, .218], [.097, .086, .041], [0, side * .25, side * .16]);
    egg(g, p.accent, [side * .137, .315, .248], [.072, .055, .017], [0, side * .22, side * .16]);
    egg(g, ink, [side * .122, .321, .261], [.022, .041, .012]);
    egg(g, p.skin, [side * .141, .374, .22], [.116, .047, .041], [0, side * .22, side * .23]);
    tube(g, ivory, [side * .101, .183, .192], [side * .096, .245, .229], .033, .005);
  }
  egg(g, p.skin, [0, .276, .236], [.055, .046, .043]);
  box(g, ink, [0, .181, .207], [.16, .029, .029], .01);
  cross(g, ivory, [-.058, .534, .164], .081, .52);
}

function torso(g, p, style) {
  tube(g, thread, [0, -.075, 0], [0, .097, 0], .199, .209, 24);
  box(g, p.coat, [0, .263, 0], [style === 1 ? .56 : .63, .55, .349], .104);
  egg(g, p.coat, [0, .489, 0], [style === 1 ? .292 : .334, .096, .168]);
  tube(g, thread, [0, .488, 0], [0, .636, 0], .133, .11, 20);
  box(g, thread, [0, .061, .001], [.516, .093, .34], .034);
  box(g, ink, [0, .28, .183], [.037, .414, .024], .007);
  for (let i = 0; i < 15; i++) box(g, steel, [0, .09 + i * .026, .2], [.027, .008, .009], .002);
  box(g, steel, [0, .408, .217], [.029, .051, .013], .004);
  if (style === 1) {
    for (const side of [-1, 1]) {
      box(g, ink, [side * .15, .386, .165], [.158, .265, .086], .025, [0, side * .18, side * .37]);
      box(g, violet, [side * .087, .37, .212], [.017, .235, .019], .005, [0, 0, side * .37]);
    }
    box(g, p.patch, [.163, .172, .189], [.16, .136, .045], .018, [0, .18, -.18]);
    box(g, steel, [.14, .175, .221], [.12, .013, .017], .004, [0, .09, -.18]);
    tube(g, p.accent, [-.213, .463, .203], [.151, .129, .212], .014);
    cross(g, p.accent, [-.185, .184, .197], .098);
    return;
  }
  if (style === 2) {
    box(g, steel, [0, .365, .153], [.422, .194, .115], .041);
    box(g, p.patch, [0, .365, .214], [.305, .118, .036], .015);
    for (let i = -2; i <= 2; i++) box(g, thread, [i * .048, .365, .238], [.023, .067, .016], .005, [0, 0, -.25]);
    for (const side of [-1, 1]) {
      box(g, thread, [side * .155, .167, .178], [.181, .118, .102], .02, [0, side * .18, 0]);
      box(g, p.accent, [side * .158, .185, .23], [.131, .025, .018], .004);
      egg(g, steel, [side * .192, .41, .211], [.022, .022, .017]);
    }
    return;
  }
  for (const side of [-1, 1]) {
    box(g, p.patch, [side * .158, .183, .174], [.161, .108, .04], .02, [0, side * .16, side * -.22]);
    box(g, thread, [side * .16, .208, .199], [.127, .017, .014], .004, [0, side * .16, side * -.22]);
    tube(g, style === 0 ? ivory : p.accent, [side * .098, .46, .16], [side * .122, .298, .196], .012);
    box(g, p.accent, [side * .246, .337, .161], [.014, .106, .018], .006, [0, side * .23, side * .11]);
    if (style === 2) box(g, steel, [side * .232, .406, .162], [.119, .073, .066], .014);
  }
  cross(g, p.accent, [-.19, .39, .195], .077);
  box(g, p.patch, [.183, .374, .193], [.083, .048, .019], .007);
  for (let i = 0; i < 5; i++) box(g, ivory, [.158 + i * .012, .373, .206], [.004, .021, .006], .001);
}

function arm(g, p, style, bone, side) {
  if (bone === 'upper_arm') {
    egg(g, p.coat, [0, -.027, 0], [.138, .136, .137]);
    egg(g, p.coat, [0, -.161, 0], [.128, .21, .123]);
    if (style === 2) {
      box(g, steel, [side * .068, -.093, .061], [.176, .171, .176], .03);
      for (const z of [-.031, .05]) ring(g, ink, [side * .156, -.101, z], .03, .007, [0, Math.PI / 2, 0]);
    }
    if (style === 1) box(g, violet, [side * .113, -.177, 0], [.047, .231, .118], .02);
    box(g, p.patch, [side * .046, -.158, .115], [.109, .129, .029], .019, [0, side * .2, 0]);
    cross(g, p.accent, [side * .047, -.158, .134], .061);
  } else if (bone === 'forearm') {
    egg(g, thread, [0, .003, 0], [.099, .084, .1]);
    egg(g, p.coat, [0, -.119, 0], [.124, .181, .121]);
    for (const y of [-.236, -.256]) ring(g, style === 0 ? ivory : p.accent, [0, y, 0], .079, .009, [Math.PI / 2, 0, 0]);
    if (style === 2) {
      box(g, steel, [0, -.117, .087], [.18, .17, .095], .029);
      for (let i = -1; i <= 1; i++) box(g, ink, [i * .042, -.117, .143], [.016, .094, .009], .004);
    } else {
      box(g, p.patch, [0, -.117, .102], [.096, .151, .045], .021);
    }
  } else {
    egg(g, style === 1 ? thread : p.skin, [0, -.058, .012], [.078, .097, .069]);
    egg(g, style === 1 ? p.skin : p.accent, [-side * .044, -.045, .051], [.041, .06, .037]);
    for (let i = -1; i <= 1; i++) box(g, style === 2 ? steel : thread, [i * .024, -.108, .059], [.015, .022, .014], .005);
  }
}

function leg(g, p, style, bone, side, profile) {
  if (bone === 'hips') {
    box(g, p.cloth, [0, -.031, 0], [.499, .174, .325], .063);
    box(g, ink, [0, .025, .006], [.459, .055, .333], .018);
    box(g, steel, [0, .019, .182], [.087, .058, .021], .008);
    box(g, thread, [0, .019, .198], [.058, .034, .015], .004);
    return;
  }
  const length = bone === 'thigh' ? profile.thigh : profile.shin;
  const width = style === 2 ? .139 : style === 1 ? .121 : .133;
  egg(g, p.cloth, [0, -length * .43, 0], [width, length * .68, .132]);
  if (bone === 'thigh') {
    box(g, p.patch, [side * .048, -length * .43, .107], [.132, .144, .062], .018, [0, side * .3, side * .08]);
    box(g, thread, [side * .049, -length * .29, .137], [.134, .042, .021], .008, [0, side * .3, side * .08]);
    box(g, p.accent, [side * .046, -length * .45, .148], [.036, .036, .009], .005);
  } else {
    if (style === 1) {
      box(g, p.cloth, [0, -length * .66, 0], [.268, .255, .271], .063, [0, 0, side * .08]);
      box(g, p.accent, [side * .097, -length * .66, .136], [.026, .178, .015], .006, [0, 0, side * .17]);
    }
    box(g, p.patch, [0, -length * .37, .103], [.17, .161, .057], .028);
    tube(g, p.cloth, [0, -length + .046, 0], [0, -length - .033, 0], .096, .085, 16);
    ring(g, thread, [0, -length + .029, 0], .086, .013, [Math.PI / 2, 0, 0]);
  }
}
function foot(g, p, style) {
  const size = style === 2 ? .311 : .276;
  box(g, rubber, [0, -.128, .067], [size + .016, .083, .414], .03);
  box(g, p.sole, [0, -.102, .07], [size + .011, .056, .414], .024);
  box(g, p.coat, [0, -.042, .055], [size, .149, .369], .054);
  box(g, thread, [0, .014, -.025], [.211, .154, .223], .043);
  box(g, style === 2 ? p.skin : p.sole, [0, -.041, .189], [size * .87, .119, .14], .049);
  for (let i = 0; i < 4; i++) {
    box(g, p.accent, [0, .047 - i * .012, .047 + i * .026], [.119, .015, .018], .006);
    for (const side of [-1, 1]) box(g, thread, [side * size * .49, -.113, -.036 + i * .076], [.027, .035, .016], .004);
  }
  if (style === 2) for (let i = -1; i <= 1; i++) egg(g, ivory, [i * .073, -.044, .244], [.026, .027, .037]);
}

function accessory(g, p, style, slot) {
  if (slot === 'head') {
    if (style === 0) {
      ring(g, thread, [0, -.268, -.022], .348, .031);
      for (const side of [-1, 1]) {
        box(g, rubber, [side * .349, -.305, -.02], [.108, .201, .19], .04, [0, 0, side * -.13]);
        ring(g, p.accent, [side * .405, -.305, -.008], .065, .009, [0, Math.PI / 2, 0]);
      }
    } else if (style === 1) {
      box(g, ink, [0, -.25, .004], [.52, .073, .359], .033);
      box(g, violet, [0, -.259, .173], [.457, .071, .091], .031);
      box(g, white, [.05, -.244, .218], [.252, .007, .01], .003);
    } else {
      tube(g, steel, [0, -.066, 0], [0, .155, 0], .018);
      egg(g, p.accent, [0, .167, 0], [.049, .049, .049]);
    }
  } else if (slot === 'arms') {
    ring(g, style === 0 ? steel : p.accent, [0, 0, 0], .083, .014, [Math.PI / 2, 0, 0]);
    box(g, p.accent, [0, 0, .092], [.078, .065, .03], .012);
  } else if (slot === 'torso') {
    box(g, thread, [0, -.047, -.074], [.296, .335, .147], .039);
    box(g, p.accent, [0, -.047, -.148], [.204, .248, .025], .019);
    cross(g, ink, [0, -.047, -.164], .122);
  } else if (slot === 'legs') {
    box(g, thread, [.021, -.035, 0], [.084, .119, .131], .019);
    box(g, p.accent, [.067, -.016, 0], [.013, .049, .048], .007);
  } else {
    ring(g, steel, [0, 0, .057], .021, .006);
    box(g, p.accent, [0, -.034, .073], [.046, .038, .018], .007, [0, 0, .42]);
  }
}

function batch(group) {
  const passes = new Map();
  for (const mesh of [...group.children]) {
    mesh.updateMatrix();
    const geometry = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry).applyMatrix4(mesh.matrix);
    geometry.deleteAttribute('uv');
    if (!passes.has(mesh.material)) passes.set(mesh.material, []);
    passes.get(mesh.material).push(geometry);
    group.remove(mesh);
  }
  for (const [mat, list] of passes) group.add(new T.Mesh(mergeVertices(mergeGeometries(list)), mat));
}

export function model(item, style, standard) {
  const root = new T.Group();
  root.name = item.id;
  const palette = palettes[style], profile = standard.profiles[item.profile];
  const parts = item.kind === 'primary' ? standard.segments[item.slot] : ['accessory'];
  for (const name of parts) {
    const group = new T.Group();
    group.name = name;
    group.userData.segment = name;
    const [bone, side] = name.split('.');
    const sign = side === 'L' ? 1 : -1;
    if (name === 'accessory') accessory(group, palette, style, item.slot);
    else if (name === 'head') head(group, palette, style);
    else if (name === 'torso') torso(group, palette, style);
    else if (item.slot === 'arms') arm(group, palette, style, bone, sign);
    else if (item.slot === 'legs') leg(group, palette, style, bone, sign, profile);
    else foot(group, palette, style);
    batch(group);
    root.add(group);
  }
  return root;
}
