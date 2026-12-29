import { block, lock, loft, mat, oval, plate, ring, rod, stitch } from './surfaces.mjs';

const bone = mat('Warm cast resin', '#ece0c6', .40, .02, 'resin');
const blush = mat('Clay shading', '#ac8b73', .63, 0, 'resin');
const tooth = mat('Ivory glaze', '#fff0cb', .27, .01);
const ink = mat('Black enamel', '#100f14', .29, .05);
const wax = mat('Matte carbon', '#211a23', .68, .025);
const metal = mat('Aged nickel', '#b3aba0', .41, .72);
const oxide = mat('Painted coral', '#b74654', .61);
const flesh = mat('Warm vinyl', '#d39771', .49, .02, 'resin');
const shadow = mat('Terracotta undertone', '#9c594f', .58);
const hair = mat('Ink-dyed indigo', '#1d2058', .30, .06);
const fringe = mat('Ultraviolet dye', '#4637a6', .34, .055);
const edge = mat('Faded electric blue', '#465ca9', .39, .035);
const iris = mat('Amethyst iris', '#614ab8', .25, .04);
const gold = mat('Yellow nickel', '#d9a85f', .39, .65);
const moss = mat('Moss cast vinyl', '#809949', .43, .02, 'resin');
const olive = mat('Olive shadows', '#536132', .6, .02, 'resin');
const slime = mat('Lime edge glaze', '#abc264', .44);
const ochre = mat('Honey enamel', '#ecb858', .29, .09);
const tape = mat('Woven repair tape', '#c1a78b', .84, 0, 'twill');

const disk = Math.PI / 2;

function scar(g, mat, [x,y,z], angle, scale = 1) {
  for (const sign of [-1, 1]) {
    block(g, mat, [x,y,z + sign * .002], [.105 * scale,.023 * scale,.013], .007, [0, .33, angle + sign * .77]);
  }
}

function recess(mesh, wells) {
  const position = mesh.geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (z <= .08) continue;
    const indent = wells.reduce((depth, [cx, cy, rx, ry, strength]) => depth +
      strength * Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2)), 0);
    position.setZ(i, z - indent * Math.min(1, (z - .08) * 10));
  }
  mesh.geometry.computeVertexNormals();
}

function skull(g) {
  const cast = loft(g, bone, [
    [.057,.064,.075,0,.034], [.099,.141,.113,0,.063], [.146,.208,.151,0,.049],
    [.225,.266,.205,0,.021], [.316,.325,.245], [.413,.343,.25,0,-.012],
    [.522,.283,.232,0,-.018], [.602,.179,.153,0,-.031], [.635,.043,.06,0,-.039],
    [.639,.001,.001,0,-.04],
  ], { steps: 40, axial: 4, squareness: .84, shade: .15 });
  recess(cast, [[-.136,.36,.098,.087,.044],[.136,.36,.098,.087,.044],[0,.275,.046,.05,.03]]);
  for (const side of [-1, 1]) {
    const r = [0, side * .31, side * -.19];
    oval(g, blush, [side * .133,.367,.218], [.119,.114,.038], r);
    oval(g, ink, [side * .142,.368,.242], [.104,.098,.028], r);
    oval(g, wax, [side * .141,.38,.262], [.078,.069,.009], r);
    oval(g, bone, [side * .179,.456,.2], [.101,.028,.037], [0,side * .16,side * -.29]);
    oval(g, blush, [side * .251,.269,.144], [.059,.033,.035], [0, side * .43, side * -.38]);
    oval(g, bone, [side * .289,.233,.054], [.047,.072,.041], [0,0,side * -.21]);
    ring(g, metal, [side * .299,.157,.083], .026,.005,[0,side * .42,0]);
    ring(g, metal, [side * .315,.19,.07], .017,.005,[0,side * .61,0]);
  }
  plate(g, ink, [0,.271,.238], [[-.029,-.016],[-.021,.013],[0,.035],[.018,.013],[.029,-.017],[.012,-.022],[0,-.008],[-.015,-.022]], .006, .005);
  plate(g, ink, [0,.171,.19], [[-.163,.025],[-.09,.035],[0,.025],[.08,.033],[.163,.063],[.148,-.015],[.071,-.044],[-.086,-.04],[-.148,-.014]], .045, .015);
  for (let i = -4; i <= 4; i++) {
    const x = i * .034, bend = Math.abs(i) * .006;
    block(g, tooth, [x,.179 + bend,.244 - i * i * .0026], [.027,.045 - bend * .27,.021], .007, [0,i * .088,i * .067]);
  }
  scar(g, oxide, [.115,.544,.194], .64);
  stitch(g, blush, [[-.179,.531,.194],[-.203,.534,.176],[-.234,.496,.174],[-.224,.466,.196]], .0028);
  for (let i = 0; i < 4; i++) {
    const y = .498 + i * .012;
    block(g, wax, [-.216 + i * .008,y,.19 - i * .001], [.017,.004,.004], .002, [0, .22, -.29]);
  }
}

function street(g) {
  loft(g, flesh, [
    [.092,.072,.079,0,.014], [.148,.099,.093,0,.079], [.183,.149,.12,0,.069],
    [.246,.191,.153,0,.057], [.324,.239,.177,0,.027], [.41,.238,.188,0,.009],
    [.51,.222,.184,0,-.012], [.585,.144,.117,0,-.019], [.608,.001,.001,0,-.02],
  ], { steps: 34, axial: 4, squareness: .88 });
  loft(g, hair, [
    [.244,.158,.088,0,-.081], [.329,.237,.179,0,-.068], [.445,.264,.211,0,-.066],
    [.555,.258,.224,0,-.072], [.642,.204,.184,0,-.051], [.690,.121,.108,0,-.047], [.704,.002,.003,0,-.047],
  ]);
  for (const side of [-1, 1]) {
    oval(g, flesh, [side * .221,.289,.018], [.054,.072,.035], [0,side * .55,side * -.2]);
    oval(g, shadow, [side * .234,.293,.044], [.024,.045,.014], [0,side * .4,side * -.19]);
    ring(g, gold, [side * .242,.223,.065], .028,.005,[0,side * .26,0]);
    ring(g, metal, [side * .268,.292,.054], .015,.004,[0,side * .25,0]);
    const mirror = shape => shape.map(([x, y]) => [x * side, y]);
    const position = [side * .103,.341,.192];
    const rotation = [0, side * .30, 0];
    plate(g, ink, position, mirror([[-.069,-.014],[-.047,.011],[.002,.024],[.072,.042],[.049,-.001],[.013,-.026],[-.043,-.024]]), .009,.004,rotation);
    plate(g, tooth, [position[0] - side * .004, .339, .204],
      mirror([[-.054,-.012],[-.026,.006],[.041,.021],[.027,-.007],[-.006,-.021],[-.035,-.022]]), .003,.002,rotation);
    oval(g, iris, [side * .083,.340,.216], [.025,.022,.009], rotation);
    oval(g, ink, [side * .083,.342,.224], [.010,.016,.005], rotation);
    oval(g, tooth, [side * .078,.35,.23], [.005,.005,.003], rotation);
    plate(g, hair, [side * .104,.393,.192], mirror([[-.065,-.023],[-.031,-.005],[.046,.028],[.065,.024],[.045,.004],[-.031,-.019]]), .01,.003,rotation);
    lock(g, side < 0 ? fringe : edge, [
      [side * .168,.609,-.103],[side * .24,.486,-.032],[side * .231,.372,.016],[side * .217,.242,.05],
    ], .072,.064);
    lock(g, hair, [[side*.144,.58,-.16],[side*.22,.441,-.154],[side*.258,.305,-.105]], .075,.052);
  }
  oval(g, flesh, [.002,.275,.208], [.023,.045,.041], [.2,0,0]);
  oval(g, shadow, [.016,.253,.225], [.008,.006,.006]);
  stitch(g, shadow, [[-.052,.205,.188],[-.012,.198,.205],[.029,.202,.201],[.064,.215,.192]], .006);
  stitch(g, tooth, [[.015,.199,.206],[.038,.202,.205],[.054,.209,.2]], .0026);
  for (const [index, points] of [
    [[-.082,.645,-.031],[-.178,.577,.102],[-.225,.506,.159],[-.252,.409,.136]],
    [[-.038,.657,-.014],[-.112,.608,.133],[-.14,.515,.201],[-.182,.436,.181]],
    [[.022,.666,-.017],[-.036,.599,.146],[-.08,.523,.204],[-.103,.446,.216]],
    [[.046,.674,-.044],[.064,.605,.143],[.006,.504,.214],[-.037,.379,.218]],
    [[.092,.643,-.061],[.139,.593,.118],[.108,.514,.184],[.067,.431,.216]],
    [[.12,.638,-.12],[.224,.552,.06],[.21,.475,.147],[.175,.423,.158]],
  ].entries()) {
    lock(g, [edge, fringe, hair][index % 3], points, .073, .058);
  }
  lock(g, edge, [[-.056,.645,-.143],[-.174,.694,-.128],[-.229,.669,-.14]], .043,.051);
  lock(g, fringe, [[.053,.623,-.16],[.16,.732,-.149],[.215,.694,-.12]], .055,.056);
  lock(g, hair, [[-.091,.59,-.19],[-.165,.521,-.258],[-.207,.445,-.23]], .073,.059);
  block(g, gold, [-.131,.244,.174], [.024,.008,.006], .003, [0,-.38,.48]);
}

function menace(g) {
  loft(g, moss, [
    [.076,.064,.054,0,.013], [.103,.151,.1,0,.047], [.158,.232,.139,0,.034],
    [.232,.313,.209,0,.007], [.332,.336,.235], [.443,.3,.22,0,-.024],
    [.527,.239,.177,0,-.029], [.591,.131,.109,0,-.044], [.617,.002,.003,0,-.046],
  ], { steps: 38, axial: 4, shade: .15 });
  for (const side of [-1, 1]) {
    const ear = oval(g, moss, [side * .368,.359,-.009], [.22,.093,.091], [0,side * -.12,side * .36]);
    ear.geometry.translate(side * .018, 0, 0);
    oval(g, olive, [side * .394,.37,.053], [.142,.049,.028], [0,side * -.16,side * .38]);
    stitch(g, slime, [[side * .322,.386,.068],[side * .385,.416,.066],[side * .47,.438,.047],[side * .522,.435,.039]], .010);
    ring(g, metal, [side * .392,.295,.037], .028,.006,[0,side * .50,.2]);
    if (side === 1) ring(g, gold, [side * .439,.312,.039], .018,.005,[0,.38,0]);
    oval(g, olive, [side * .139,.323,.21], [.112,.101,.044], [0,side * .26,side * .25]);
    oval(g, ink, [side * .14,.316,.234], [.095,.081,.031], [0,side * .3,side * .20]);
    oval(g, ochre, [side * .136,.319,.254], [.077,.057,.017], [0,side * .24,side * .18]);
    oval(g, ink, [side * .112,.319,.27], [.015,.051,.012], [0,side * .15,.08]);
    oval(g, tooth, [side * .109,.34,.279], [.008,.009,.004]);
    oval(g, moss, [side * .144,.381,.224], [.121,.041,.057], [0,side * .21,side * .23]);
    oval(g, moss, [side * .2,.245,.161], [.081,.043,.05], [0,side * .12,side * .36]);
    rod(g, tooth, [side * .101,.174,.17], [side * .116,.242,.191], .022,.002,16);
  }
  oval(g, moss, [0,.279,.224], [.058,.044,.055]);
  for (const x of [-.022,.022]) oval(g, olive, [x,.267,.267], [.012,.007,.006]);
  stitch(g, olive, [[-.105,.188,.187],[-.051,.171,.212],[0,.175,.216],[.05,.17,.212],[.104,.184,.191]], .008);
  scar(g, tape, [-.086,.525,.146], -.62,.88);
  for (let i = 0; i < 5; i++) {
    oval(g, olive, [.105 + i * .014,.466 - i * .009,.18 - i * .006], [.007,.005,.003]);
  }
}

export function sculptHead(group, style) {
  rod(group, wax, [0,-.05,0],[0,.12,0], .091,.102,20);
  ring(group, wax, [0,.018,0], .097,.009,[disk,0,0]);
  if (style === 0) skull(group);
  else if (style === 1) street(group);
  else menace(group);
}
