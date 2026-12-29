import { Group } from 'three';
import { batch, block, loft, mat, oval, plate, ring, rod, stitch } from './surfaces.mjs';
import { sculptHead } from './heads.mjs';

const graphite = mat('Blackened rubber', '#17171b', .80, 0, 'leather');
const black = mat('Black nylon', '#191920', .76, 0, 'twill');
const pale = mat('Aged cream piping', '#a99d82', .67, 0, 'knit');
const nickel = mat('Satin nickel hardware', '#c1b8a7', .42, .73);
const darkMetal = mat('Oxidised steel', '#4d4d54', .46, .73, 'resin');
const resin = mat('Cast bisque hands', '#cabca2', .43, .01, 'resin');
const glass = mat('Smoked glass insert', '#212244', .15, .38);
const polish = mat('Chalk outsole', '#d9cdb1', .72, 0, 'resin');
const palettes = [
  { shell: mat('Washed black bomber twill', '#302c30', .8, 0, 'twill'),
    sleeve: mat('Burgundy tumbled leather', '#64232f', .48, .02, 'leather'),
    cuff: mat('Ribbed charcoal knit', '#282226', .8, 0, 'knit'),
    pants: mat('Graphite canvas cargos', '#393738', .83, 0, 'twill'),
    panel: mat('Faded plum canvas', '#545056', .78, 0, 'twill'),
    color: mat('Acid embroidered trim', '#b1bd55', .8, 0, 'knit'),
    hand: resin, sole: polish },
  { shell: mat('Ink-plum satin ripstop', '#201b39', .47, .05, 'twill'),
    sleeve: mat('Dye-washed violet ripstop', '#30245b', .59, .03, 'twill'),
    cuff: mat('Violet ribbed knit', '#18172b', .77, 0, 'knit'),
    pants: mat('Faded ink denim', '#333045', .86, 0, 'twill'),
    panel: mat('Violet cargo patch material', '#4d4167', .78, .02, 'twill'),
    color: mat('Reflective lavender trim', '#9f94de', .38, .1),
    hand: mat('Carbon cut-off glove', '#35282f', .77, 0, 'leather'), sole: mat('Dyed oyster rubber', '#aba0ad', .76, 0, 'resin') },
  { shell: mat('Olive chassis plating', '#58613c', .48, .38, 'resin'),
    sleeve: mat('Olive powder-coated plates', '#535739', .50, .34, 'resin'),
    cuff: mat('Ribbed joint gasket', '#35362b', .80, .04, 'knit'),
    pants: mat('Flax canvas fatigues', '#7b705a', .88, 0, 'twill'),
    panel: mat('Darker utility canvas', '#524b3b', .86, 0, 'twill'),
    color: mat('Amber safety enamel', '#d79443', .48, .10),
    hand: mat('Moss cast vinyl', '#83988a', .50, 0, 'resin'), sole: mat('Clay vulcanized rubber', '#9c8b6b', .72, 0, 'resin') },
];

const axis = [Math.PI / 2, 0, 0];

function cross(g, material, [x, y, z], size, angle = .72) {
  block(g, material, [x,y,z], [size,size * .20,.008], .004, [0,0,angle]);
  block(g, material, [x,y,z + .001], [size,size * .20,.008], .004, [0,0,angle + Math.PI / 2]);
}

function zip(g, from, to, count = 11) {
  rod(g, black, from, to, .012);
  for (let i = 0; i < count; i++) {
    const blend = i / (count - 1);
    const point = from.map((value,j) => value + (to[j] - value) * blend);
    block(g, darkMetal, [point[0],point[1],point[2] + .009], [.019,.005,.008], .002);
  }
  ring(g, nickel, [to[0],to[1] - .017,to[2] + .014], .015,.003,[.31,0,0],[.65,1,1]);
}

function snaps(g, x, y, z, count, interval) {
  for (let i = 0; i < count; i++) {
    oval(g, nickel, [x,y - i * interval,z], [.008,.008,.004]);
  }
}

function bomber(g, p) {
  const theme = { squareness: .78, folds: .07, shade: .14 };
  loft(g, p.shell, [
    [-.052,.193,.137], [.011,.214,.15], [.089,.257,.169], [.18,.278,.182],
    [.292,.292,.188], [.409,.31,.167], [.477,.316,.145], [.528,.246,.127],
    [.553,.149,.112], [.56,.105,.098],
  ], theme);
  loft(g, p.cuff, [[-.05,.172,.118],[-.017,.23,.159],[.04,.249,.164],[.086,.257,.168]], { squareness: .73, folds: .025 });
  loft(g, p.cuff, [[.488,.151,.119],[.558,.133,.11],[.631,.108,.099],[.641,.097,.095]]);
  zip(g, [0,.043,.171],[0,.521,.14]);
  for (const side of [-1, 1]) {
    stitch(g, pale, [[side * .098,.569,.107],[side * .086,.479,.16],[side * .101,.377,.184]], .006);
    rod(g, nickel, [side * .101,.378,.182],[side * .108,.359,.185], .007);
    block(g, p.panel, [side * .155,.18,.164], [.147,.128,.07], .015, [0,side * .29,side * -.22]);
    block(g, p.cuff, [side * .176,.214,.199], [.134,.025,.016], .007, [0,side * .26,side * -.20]);
    stitch(g, pale, [[side * .082,.193,.182],[side * .151,.209,.2],[side * .219,.229,.174]], .004);
  }
  block(g, black, [-.171,.35,.181], [.108,.088,.024], .01, [0,-.19,-.08]);
  cross(g, p.color, [-.17,.352,.200], .073);
  plate(g, p.panel, [.184,.378,.171], [[-.049,-.02],[.035,-.02],[.048,0],[.037,.028],[-.05,.024]], .012,.005,[0,.30,.1]);
  snaps(g,.189,.385,.198,1,.02);
}

function vest(g, p) {
  loft(g, p.shell, [
    [-.055,.19,.121], [.007,.232,.15], [.096,.226,.154], [.196,.232,.152],
    [.305,.253,.158], [.418,.282,.154], [.492,.279,.127], [.551,.151,.114], [.563,.10,.10],
  ], { squareness: .76, folds: .052 });
  loft(g, black, [[.505,.135,.103],[.556,.128,.109],[.63,.111,.096],[.642,.10,.092]]);
  zip(g, [.047,.03,.152], [.086,.494,.135], 13);
  plate(g, p.panel, [-.126,.365,.139], [[-.106,.124],[.01,.143],[.109,.051],[.02,-.147],[-.029,-.112]], .023,.009,[0,-.11,0]);
  plate(g, black, [.146,.357,.139], [[-.058,.139],[.051,.128],[.071,.047],[-.049,-.108]], .023,.008,[0,.15,0]);
  stitch(g, p.color, [[-.208,.473,.17],[-.135,.365,.175],[-.045,.226,.157]], .007);
  stitch(g, p.color, [[.202,.471,.137],[.172,.389,.171],[.11,.294,.164]], .005);
  block(g, p.panel, [-.135,.107,.152], [.142,.108,.039], .019, [0,-.18,-.12]);
  block(g, graphite, [.151,.151,.164], [.138,.069,.04], .01, [0,.16,-.11]);
  block(g, p.color, [.164,.161,.189], [.073,.019,.014], .004, [0,.18,-.1]);
  ring(g, nickel, [0,.56,.128], .017,.004,[0,.12,0]);
  stitch(g, p.color, [[-.17,.017,.145],[-.067,.025,.16],[.046,.009,.165],[.18,.02,.147]], .004);
}


function armor(g, p) {
  loft(g, p.shell, [
    [-.057,.185,.145],[.005,.23,.159],[.097,.27,.164],[.198,.29,.17],
    [.331,.312,.164],[.45,.324,.154],[.507,.282,.139],[.565,.14,.108],
  ], { squareness: .73, folds: .02 });
  loft(g, p.cuff, [[.475,.155,.107],[.55,.14,.12],[.636,.112,.09],[.643,.098,.091]]);
  const chest = [[-.181,.081],[-.137,.106],[.149,.097],[.19,.034],[.161,-.07],[-.147,-.075],[-.19,-.03]];
  plate(g, darkMetal, [0,.356,.155], chest, .042,.023);
  plate(g, graphite, [0,.357,.205], [[-.131,.04],[.114,.04],[.133,.016],[.104,-.044],[-.115,-.044]], .013,.012);
  for (let i = -2; i <= 2; i++) block(g, nickel, [i * .047,.357,.225], [.019,.066,.014], .005, [0,0,-.30]);
  for (const side of [-1,1]) {
    const x = side * .201;
    block(g, p.panel, [x,.144,.152], [.167,.118,.11], .021, [0,side * .32,side * .09]);
    block(g, graphite, [x,.188,.20], [.135,.044,.029], .009, [0,side * .32,side * .09]);
    block(g, p.color, [x,.174,.22], [.087,.019,.013], .003, [0,side * .32,side * .09]);
    oval(g, nickel, [side * .211,.417,.185], [.016,.017,.01]);
  }
  block(g, darkMetal, [0,.15,.179], [.077,.146,.039], .009);
  for (const x of [-.02,0,.02]) oval(g, p.color, [x,.167,.201], [.006,.006,.006]);
  rod(g, nickel, [-.145,.028,.114],[.145,.028,.114], .014);
}

function arm(g, p, style, bone, side) {
  if (bone === 'upper_arm') {
    loft(g, p.sleeve, [
      [-.366,.067,.066],[-.329,.094,.087],[-.274,.104,.097,side * .005,-.002],
      [-.185,style === 1 ? .101 : .124,.118,side * .004,-.006],[-.086,.123,.122],[-.008,.115,.115],[.065,.078,.088],[.093,.025,.035],
    ], { folds: style === 2 ? .022 : .087, shade: .13 });
    if (style === 2) {
      block(g, darkMetal, [side * .076,-.075,.039], [.155,.197,.215], .045,[0,side * .24,side * -.13]);
      block(g, nickel, [side * .075,-.07,.141], [.11,.094,.029], .017,[0,side * .3,side * -.16]);
      ring(g, black, [side * .147,-.098,.063], .032,.007,[0,Math.PI / 2,0]);
    } else if (style === 0) {
      for (const x of [side * .052, side * .081]) {
        stitch(g, pale, [[x,-.011,.094],[x,-.075,.116],[x,-.146,.119],[x,-.196,.104]], .006);
      }
      cross(g, p.color, [side * .045,-.219,.112], .048);
    } else {
      plate(g, p.panel, [side * .048,-.122,.108], [[-.046,.052],[.037,.049],[.057,-.048],[.021,-.073],[-.053,-.048]], .022,.009,[0,side * .2,0]);
      stitch(g, p.color, [[side * .089,-.073,.132],[side * .093,-.108,.136],[side * .079,-.146,.125]], .004);
    }
    return;
  }
  if (bone === 'forearm') {
    oval(g, p.cuff, [0,.003,0], [.091,.071,.081]);
    loft(g, p.sleeve, [
      [-.274,.077,.073],[-.239,.08,.08],[-.194,.096,.094,side * .007,.008],
      [-.121,style === 1 ? .119 : .104,.107,side * .006,.002],[-.052,.101,.099],[.006,.09,.084],[.041,.078,.074],
    ], { folds: style === 2 ? .035 : .065 });
    loft(g, p.cuff, [[-.282,.076,.067],[-.268,.083,.074],[-.238,.083,.074],[-.226,.078,.07]], { axial: 2, steps: 20 });
    if (style === 2) {
      plate(g, darkMetal, [0,-.128,.088], [[-.067,.063],[.065,.077],[.085,.014],[.056,-.062],[-.062,-.077],[-.087,-.018]], .037,.013);
      for (let i = -1; i <= 1; i++) block(g, nickel, [i * .038,-.127,.132], [.012,.072,.01], .004,[0,0,-.2]);
      ring(g, p.color, [0,-.246,0], .075,.008,axis);
    } else {
      const x = side * .036;
      block(g, p.sleeve, [x,-.119,.098], [.107,.11,.02], .012,[0,side*.18,side*.22]);
      stitch(g, p.color, [[x-.031,-.06,.106],[x+.005,-.102,.116],[x+.043,-.144,.106]], .0038);
      if (style === 0) for (const y of [-.251,-.264]) ring(g, pale, [0,y,0], .076,.006,axis,[1,.94,1]);
    }
    return;
  }
  oval(g, p.hand, [0,-.046,.009], [.072,.081,.066], [0,side * .23,side * .08]);
  for (let i = 0; i < 4; i++) {
    const x = side * (.052 - i * .031);
    const y = -.086 - .016 * Math.sin(i * 1.04);
    const finish = style === 1 && i < 2 ? resin : p.hand;
    oval(g, finish, [x,y,.019 + i*.008], [.018,.039,.023],[.57,0,side*.15]);
    if (style === 2) oval(g, darkMetal, [x,y-.018,.048 + i*.006], [.015,.019,.009]);
  }
  oval(g, style === 1 ? resin : p.hand, [-side * .052,-.051,.046], [.025,.052,.029], [.6,side * .1,side * -.29]);
  if (style === 1) block(g, graphite, [0,-.036,.064], [.094,.055,.014], .012, [0,.13,.12]);
}

function trousers(g, p, style, bone, side, profile) {
  if (bone === 'hips') {
    loft(g, p.pants, [
      [-.111,.158,.107],[-.094,.226,.142],[-.035,.255,.154],[.017,.238,.153],[.055,.208,.133],
    ], { squareness: .73, folds: .051 });
    loft(g, black, [[-.014,.241,.151],[.005,.246,.157],[.035,.238,.152],[.053,.214,.145]], { steps: 26, axial: 2, squareness: .78 });
    block(g, nickel, [.014,.018,.179], [.074,.058,.024], .009);
    block(g, black, [.014,.017,.194], [.047,.032,.013], .007);
    for (const x of [-.173,-.086,.097,.175]) block(g, p.panel, [x,.013,.145], [.023,.069,.021], .005,[0,x * 2,0]);
    return;
  }
  const thigh = bone === 'thigh';
  const length = thigh ? profile.thigh : profile.shin;
  const wider = style === 2 ? .022 : style === 1 ? .014 : .004;
  if (thigh) {
    loft(g, p.pants, [
      [-length-.052,.069,.073],[-length+.005,.108,.109],[-length*.68,.128+wider,.127,side*.009,.004],
      [-length*.31,.14+wider,.136,side*.014,.012],[-.019,.133,.135],[.04,.108,.12],[.079,.07,.085],
    ], { squareness: .92, folds: .088, shade: .15 });
    const x = side * .069, y = -length * .43;
    block(g, p.panel, [x,y,.114], [.152,.165,.071], .024,[0,side*.37,side * .13]);
    block(g, p.pants, [x + side * .013,y+.052,.154], [.141,.037,.021], .008,[0,side*.39,side*.13]);
    oval(g, nickel, [x+.005,y+.043,.166], [.009,.009,.004]);
    stitch(g, p.color, [[x+side*.048,y+.037,.153],[x+side*.051,y+.003,.153],[x+side*.049,y-.049,.152]], .0037);
    if (style === 1) stitch(g, black, [[side*.116,-.04,.051],[side*.145,y,.058],[side*.112,-length+.042,.039]], .010);
    return;
  }
  const hem = style === 1 ? .14 : style === 2 ? .127 : .106;
  loft(g, p.pants, [
    [-length-.038,.083,.083],[-length+.003,.091,.089],[-length+.04,hem,.120,side*.008,.017],
    [-length*.61,hem,.12,side*.01,-.001],[-length*.34,.111+wider,.117,side*.005,.003],
    [-.035,.115,.116],[.021,.105,.098],[.049,.069,.072],
  ], { squareness: .88, folds: style === 2 ? .051 : .081 });
  if (style === 2) {
    block(g, p.panel, [side*.03,-length*.31,.112], [.173,.12,.047], .017,[0,side*.15,.22*side]);
    cross(g, p.color, [side*.025,-length*.32,.141], .064);
  } else if (style === 1) {
    plate(g, p.color, [side*.042,-length*.57,.109],
      [[-.046,-.132],[-.012,-.092],[.036,.037],[.006,.006],[.03,.092],[.055,.053],[.024,-.043],[.041,-.024],[.014,-.106]], .006,.003);
  } else {
    block(g, p.panel, [0,-length*.3,.113], [.149,.112,.037], .021);
    stitch(g, pale, [[-.064,-length*.18,.118],[-.055,-length*.22,.135],[.055,-length*.22,.134],[.068,-length*.19,.123]], .0031);
  }
  ring(g, p.panel, [0,-length+.025,0], .088,.01,axis);
}

function shoes(g, p, style, side) {
  const broad = style === 2 ? .148 : style === 1 ? .128 : .139;
  loft(g, graphite, [
    [-.17,broad*.89,.176,0,.079],[-.159,broad,.202,0,.077],
    [-.126,broad+.004,.209,0,.079],[-.101,broad-.008,.196,0,.079],
  ], { steps: 32, axial: 3, squareness: .65 });
  loft(g, p.sole, [
    [-.147,broad-.009,.192,0,.079],[-.133,broad+.003,.209,0,.082],
    [-.092,broad+.001,.207,0,.078],[-.071,broad-.01,.19,0,.074],
  ], { steps: 32, axial: 2, squareness: .68, folds: .02 });
  loft(g, p.shell, [
    [-.102,broad-.009,.187,0,.086],[-.059,broad-.013,.189,0,.085],
    [-.028,broad-.031,.162,0,.039],[.013,.103,.115,0,-.017],[.061,.103,.111,0,-.023],[style === 1 ? .115 : .077,.089,.103,0,-.021],
  ], { steps: 32, squareness: .81, folds: .024, shade: .17 });
  oval(g, style === 2 ? p.sleeve : style === 1 ? black : p.sole, [0,-.05,.19], [broad-.021,.051,.087],[.11,0,0]);
  if (style === 1) {
    loft(g, black, [[.039,.103,.109,0,-.02],[.055,.111,.113,0,-.02],[.076,.11,.113,0,-.02]], { steps: 20, axial: 2, squareness: .8 });
    block(g, darkMetal, [side*.082,.068,.055], [.042,.037,.026], .008, [0,side*.31,0]);
  }
  block(g, p.panel, [0,.011,.06], [.121,.12,.037], .018,[1.03,0,0]);
  stitch(g, p.color, [[side*.103,-.064,.203],[side*.125,-.035,.079],[side*.092,.025,-.051]], .005);
  for (let i = 0; i < 4; i++) {
    const x = (i % 2 ? -1 : 1) * .018, y = .016 - i * .012, z = .053 + i * .026;
    block(g, graphite, [0,y-.003,z], [.115,.008,.022], .004,[.4,0,0]);
    stitch(g, style === 0 ? pale : p.color, [[-.051,y,z],[x,y+.008,z+.013],[.054,y,z+.009]], .006);
    for (const direction of [-1,1]) {
      block(g, graphite, [direction*(broad-.008),-.126,-.083 + i * .094], [.026,.032,.036], .009,[0,direction*.18,0]);
      block(g, graphite, [direction*.065,-.165,-.064 + i * .093], [.089,.01,.061], .004);
    }
  }
  block(g, graphite, [0,-.041,-.125], [.095,.071,.028], .01,[0,0,0]);
  if (style === 2) for (let i = -1; i <= 1; i++) {
    oval(g, resin, [i*.074,-.061,.238], [.029,.026,.041],[.22,i*.13,0]);
  }
}

function headwear(g, p, style) {
  if (style === 0) {
    const bridge = [[-.324,-.263,-.019],[-.344,-.039,-.027],[-.253,.049,-.031],
      [0,.085,-.042],[.253,.049,-.031],[.344,-.039,-.027],[.324,-.263,-.019]];
    stitch(g, graphite, bridge, .029,32);
    stitch(g, darkMetal, bridge.map(([x,y,z]) => [x,y+.02,z]), .012,32);
    for (const side of [-1,1]) {
      const x = side * .32;
      block(g, p.cuff, [x,-.286,-.012], [.112,.201,.173], .035, [0,side * .15,side * -.20]);
      block(g, darkMetal, [side * .37,-.278,-.01], [.061,.165,.145], .026,[0,side*.13,side*-.19]);
      ring(g, p.color, [side*.411,-.28,-.016], .051,.007,[0,side*Math.PI / 2,0]);
      rod(g, nickel, [side*.32,-.138,-.057],[side*.362,-.21,-.046], .013);
    }
  } else if (style === 1) {
    for (const side of [-1,1]) {
      block(g, graphite, [side * .117,-.163,.192], [.214,.09,.057], .024, [0,side*.24,side*.13]);
      block(g, glass, [side * .113,-.162,.219], [.174,.063,.024], .02, [0,side*.24,side*.13]);
      stitch(g,p.color,[[side*.037,-.144,.236],[side*.094,-.135,.246],[side*.174,-.128,.215]],.0036);
    }
    rod(g, nickel, [-.05,-.147,.215],[.05,-.147,.215], .012);
    stitch(g, black, [[-.212,-.146,.16],[-.241,-.145,-.062],[0,-.188,-.224],[.241,-.145,-.062],[.212,-.146,.16]], .021,25);
  } else {
    block(g, darkMetal, [0,-.032,-.034], [.116,.083,.102], .018,[.12,0,0]);
    rod(g, nickel, [0,-.025,-.035],[-.048,.162,-.019], .023,.016);
    ring(g, p.color, [0,.003,-.03], .041,.009,axis);
    oval(g, p.color, [-.048,.166,-.019], [.041,.038,.042]);
    oval(g, resin, [-.060,.18,.008], [.017,.012,.008]);
  }
}

function accessory(g, p, style, slot) {
  if (slot === 'head') {
    headwear(g,p,style);
  } else if (slot === 'arms') {
    ring(g, style === 0 ? nickel : style === 1 ? black : p.color, [0,0,0], .082,.013,axis);
    if (style === 0) {
      for (let i = 0; i < 7; i++) {
        const a = i * 2 * Math.PI / 7;
        ring(g, darkMetal, [.084*Math.cos(a),0,.084*Math.sin(a)], .017,.005,[Math.PI/2,a,0],[1.25,1,1]);
      }
      ring(g, nickel, [0,-.02,.103], .018,.005);
    } else {
      block(g, nickel, [0,0,.083], [.084,.068,.043], .014);
      block(g, glass, [0,0,.106], [.061,.044,.011], .009);
      block(g, p.color, [.009,.009,.112], [.031,.005,.005], .002);
    }
  } else if (slot === 'torso') {
    block(g, black, [0,-.024,-.073], [.276,.309,.169], .044);
    block(g, p.panel, [0,-.043,-.153], [.235,.242,.056], .024);
    block(g, p.cuff, [0,.09,-.156], [.218,.073,.043], .017);
    for (const x of [-.07,.07]) {
      block(g, graphite, [x,-.055,-.184], [.029,.218,.018], .005);
      ring(g, nickel, [x,.021,-.196], .022,.004,[0,.16,0],[.77,1,1]);
    }
    cross(g, p.color, [0,-.089,-.203], .071);
    stitch(g, nickel, [[-.093,.124,-.137],[0,.153,-.14],[.093,.124,-.137]], .008);
  } else if (slot === 'legs') {
    if (style === 1) {
      for (let i = 0; i < 7; i++) ring(g, nickel, [.042 + .068 * Math.sin(i * .29),-.026 * i,.038 + .026 * Math.sin(i * .48)],
        .016,.005,[0,i % 2 ? .7 : -.6,i * .13],[.71,1,1]);
      block(g, darkMetal, [.016,.008,.037], [.059,.044,.026], .008);
    } else {
      block(g, black, [.019,-.035,0], [.073,.118,.124], .019);
      block(g, p.panel, [.048,-.024,.012], [.056,.092,.103], .017);
      block(g, p.cuff, [.055,.009,.018], [.062,.034,.103], .011);
      ring(g, nickel, [.085,-.007,.033], .016,.004,[0,Math.PI / 2,0]);
      block(g, p.color, [.079,-.044,.005], [.01,.024,.04], .004);
    }
  } else {
    ring(g, nickel, [0,.011,.065], .022,.004);
    if (style === 2) rod(g, resin, [0,-.048,.086], [.019,-.008,.065], .003,.015);
    else if (style === 0) plate(g,p.color,[0,-.028,.076], [[-.02,-.021], [.014,-.019],[.015,-.008],[.028,-.006],[.024,.013],[.011,.014],[.008,.024],[-.014,.024],[-.019,.011],[-.028,.009],[-.025,-.006],[-.019,-.007]],.008,.003);
    else block(g, p.color, [0,-.030,.077], [.035,.062,.012], .006,[0,0,-.20]);
  }
}

export function model(item, style, standard) {
  const root = new Group();
  root.name = item.id;
  const p = palettes[style];
  const profile = standard.profiles[item.profile];
  const parts = item.kind === 'primary' ? standard.segments[item.slot] : ['accessory'];
  for (const name of parts) {
    const group = new Group();
    group.name = name;
    group.userData.segment = name;
    const [bone, sideName] = name.split('.');
    const side = sideName === 'L' ? 1 : -1;
    if (item.kind === 'accessory') accessory(group, p, style, item.slot);
    else if (name === 'head') sculptHead(group, style);
    else if (name === 'torso') [bomber, vest, armor][style](group, p);
    else if (item.slot === 'arms') arm(group, p, style, bone, side);
    else if (item.slot === 'legs') trousers(group, p, style, bone, side, profile);
    else shoes(group, p, style, side);
    batch(group);
    root.add(group);
  }
  return root;
}
