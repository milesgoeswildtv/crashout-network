// Accessories are sculpted around a socket-local mounting plate. Positive Z faces
// the viewer; the socket orientation puts that face on the outside of the garment.
import { Group } from 'three';
import { block, disc, finish, joint, line, material, oval, panel, ring } from './sculpt.mjs';
const colors={ivory:'#f4dfb8',chrome:'#c2c8c9',gold:'#c7a261',ink:'#282530',red:'#bb414d',pink:'#ec84a4',mint:'#64ddae',blue:'#739ebd',brown:'#825c43',paper:'#d5bc92',purple:'#9174b5',amber:'#efa93d'};
const finishes=Object.fromEntries(Object.entries(colors).map(([k,v])=>[k,material(k,v,['paper','brown'].includes(k)?.76:.31,['gold','chrome'].includes(k)?.76:.08)]));
function bench(g){
  const b=(m,x,y,z,w,h,d,a=0)=>block(g,finishes[m],[x,y,z],[w,h,d],.022,[0,0,a]);
  const o=(m,x,y,z,w,h,d,a=0)=>oval(g,finishes[m],[x,y,z],[w,h,d],[0,0,a]);
  const r=(m,x,y,z,rad,th=.022,sx=1,sy=1)=>ring(g,finishes[m],[x,y,z],rad,th,[sx,sy,1]);
  const c=(m,x,y,z,rad,depth=.036)=>disc(g,finishes[m],[x,y,z],rad,depth);
  const l=(m,pts,t=.018)=>line(g,finishes[m],pts,t);
  const f=(m,x,y,z,w,h,a=0,poly=[[-.5,.5],[.5,.5],[.48,-.36],[.33,-.46],[.23,-.39],[.08,-.5],[-.03,-.42],[-.16,-.5],[-.5,-.43]])=>panel(g,finishes[m],[x,y,z],poly.map(([u,v])=>[u*w,v*h]),.032,[0,0,a]);
  const bars=(x,y,z,n,w,m='ink')=>{for(let i=0;i<n;i++)b(m,x,y-i*.09,z,w*(1-(i%3)*.12),.019,.012);};
  const petal=(x,y,z,m='red',n=6)=>{for(let i=0;i<n;i++){const a=i*2*Math.PI/n;o(m,x+.12*Math.sin(a),y+.12*Math.cos(a),z,.078,.138,.054,-a);}o('gold',x,y,z+.047,.054,.054,.025);};
  const key=(x,y,z,m,angle=0)=>{r(m,x,y,z,.089,.028);l(m,[[x,y-.08,z],[x+angle,y-.245,z],[x+angle+.075,y-.23,z]],.029);};
  const bell=(m)=>{b('ink',0,-.17,.075,.70,.085,.31);o(m,0,.012,.095,.296,.232,.179);o('chrome',0,.242,.09,.065,.039,.055);};
  return {b,o,r,c,l,f,bars,petal,key,bell};
}
function head(name,t){
  const {b,o,r,c,l,f,bars,bell}=t;
  switch(name){
    case 'Ticket Stub Halo':l('brown',[[-.53,.02,0],[-.33,.27,0],[0,.34,0],[.32,.27,0],[.53,.02,0]],.044);
      for(let i=-1;i<=1;i++){f(i?'paper':'ivory',i*.37,.36-Math.abs(i)*.08,.035,.28,.45,-i*.36);bars(i*.37,.39-Math.abs(i)*.08,.073,2,.15);}break;
    case 'Bottlecap Barrette':b('chrome',0,0,0,.79,.10,.11);for(let j=0;j<13;j++){const a=j*2*Math.PI/13;b('red',.21*Math.sin(a),.21*Math.cos(a),.10,.098,.10,.09,-a);}c('red',0,0,.136,.208);r('ivory',0,0,.163,.137,.012);break;
    case 'Laundry Token Disc':r('gold',0,.015,.09,.224,.076);r('chrome',0,.015,.125,.33,.016);b('ink',0,-.22,.05,.38,.085,.07);break;
    case 'Call Bell':bell('chrome');break;
    case 'Bent Antenna':for(const s of [-1,1]){b('ink',s*.18,.027,0,.146,.10,.14);l('chrome',[[s*.18,.043,0],[s*.245,.39,0],[s*.401,.48,-.034],[s*.47,.71,.012]],.025);o('red',s*.47,.71,.012,.045,.046,.044);}break;
    case 'Blue Hour Lenses':for(const s of [-1,1]){o('blue',s*.39,-.03,.08,.32,.199,.065,s*.12);l('chrome',[[s*.66,.023,.05],[s*.69,.03,-.12],[s*.61,-.036,-.29]],.022);b('purple',s*.39,-.095,.139,.40,.027,.02,s*.12);}l('gold',[[-.135,.035,.115],[0,.119,.12],[.135,.035,.115]],.027);break;
    case 'Voicemail Receiver':o('purple',0,0,.09,.238,.32,.135);r('ink',0,.017,.205,.159,.039,.83,1.21);for(let i=0;i<5;i++)r('chrome',.122,-.155-i*.049,.126,.043,.011);break;
    case 'Wake Fascinator':f('ink',0,.17,.017,.94,.39,.17);for(let i=-2;i<=2;i++)l('purple',[[i*.11-.06,.32,.065],[i*.11+.069,.09,.065]],.009);
      f('chrome',.16,.44,.07,.139,.58,-.49,[[-.5,-.5],[.25,-.3],[.41,.13],[.16,.5],[-.39,.19]]);break;
    case 'Misprint Tiara':for(let i=-1;i<=1;i++){const x=i*.31,h=.28+(1-Math.abs(i))*.15;l('pink',[[x-.14,.02,.02],[x+.018,h+.10,.02],[x+.15,.02,.02]],.043);l('mint',[[x-.113,.021,.081],[x+.042,h+.052,.081],[x+.17,.021,.081]],.024);b('ivory',x,.157,.085,.13,.032,.024);}break;
    default:throw Error(name);
  }
}
function arms(name,t){
  const {b,o,r,c,l,f,bars,petal,key}=t;
  switch(name){
    case 'Tamper Band':f('mint',0,0,.09,.70,.28,-.15);b('ivory',.21,.026,.14,.109,.156,.054,-.15);bars(-.085,.019,.137,2,.18);break;
    case 'Key Return':for(let i=0;i<6;i++)r('mint',-.16+i*.049,.10,.12,.066,.017);key(.15,.021,.11,'chrome',.037);break;
    case 'Stamp Pad':b('brown',0,-.05,.12,.59,.34,.10);b('purple',0,-.058,.183,.48,.241,.036);b('chrome',0,.139,.094,.52,.065,.072);f('ink',0,.244,.068,.53,.21);break;
    case 'Mic Clip':l('chrome',[[-.224,.164,.13],[-.218,-.012,.16],[0,-.167,.18],[.196,-.032,.16],[.236,.127,.13]],.057);b('ink',0,-.186,.085,.20,.111,.13);break;
    case 'Grease Pencil':b('ivory',0,.022,.115,.13,.59,.093,-.37);f('ink',-.097,.30,.12,.118,.141,-.37,[[0,.5],[.5,-.5],[-.5,-.5]]);b('brown',0,-.017,.175,.29,.114,.05,-.13);break;
    case 'Change Counter':for(let i=-1;i<=1;i++){o('gold',i*.15,.01+(i===0?.05:0),.136,.103,.211,.09,-i*.27);r('chrome',i*.15,.153,.18,.077,.014,1,.72);}break;
    case 'Payphone Dial':c('chrome',0,.02,.121,.299);c('ink',0,.02,.145,.251);for(let i=0;i<9;i++){const a=i*.64;c('ivory',.181*Math.sin(a),.020+.181*Math.cos(a),.17,.037);}c('purple',0,.020,.176,.082);break;
    case 'Velvet Handstamp':for(const s of [-1,1])f('red',s*.088,-.145,.095,.15,.297,s*.27);for(let i=0;i<7;i++)o('red',.118*Math.sin(i*.897),.031+.116*Math.cos(i*.897),.15,.10,.099,.049);r('gold',0,.03,.191,.113,.014);break;
    case 'Neon Level Meter':b('ink',0,.025,.114,.69,.34,.12);for(let i=0;i<6;i++)b(i>3?'amber':'mint',-.245+i*.097,-.048+i*.014,.184,.060,.059+i*.032,.035);break;
    case 'Minute Hand Funeral':c('chrome',0,.017,.126,.282);c('ink',0,.017,.164,.237);petal(0,.017,.198,'purple',7);r('chrome',0,.017,.247,.22,.021);l('ivory',[[0,.014,.252],[-.041,.14,.252]],.011);break;
    default:throw Error(name);
  }
}
function torso(name,t){
  const {b,o,r,c,l,f,bars,petal}=t;
  switch(name){
    case 'Coat Token':f('brown',0,-.018,.063,.31,.64,.19);c('gold',0,.031,.125,.21);l('ink',[[-.07,.084,.15],[.08,.087,.15],[-.021,-.062,.15]],.017);break;
    case 'Order Pad':b('brown',0,-.024,.058,.59,.75,.12);f('ivory',0,-.045,.127,.505,.626,.045);bars(-.012,.118,.170,4,.35);o('brown',.142,-.181,.168,.052,.036,.008);break;
    case 'Crew Pass':b('blue',0,0,.064,.54,.73,.08);f('ivory',0,-.024,.118,.46,.56);o('purple',0,.089,.157,.092,.091,.012);bars(0,-.097,.158,2,.28);for(const s of [-1,1])r('chrome',s*.14,.32,.115,.055,.013);break;
    case 'Takeout Sling':f('brown',0,-.06,.096,.82,.69);l('paper',[[-.35,.204,.145],[0,-.051,.176],[.35,.205,.145]],.024);l('paper',[[-.269,-.313,.15],[0,-.053,.173],[.303,-.309,.14]],.016);l('brown',[[-.25,.20,.09],[-.15,.43,.09],[.16,.43,.09],[.25,.20,.09]],.041);break;
    case 'Bus Rosette':for(let i=0;i<8;i++){const a=i*.785;f(i%2?'paper':'ivory',.122*Math.sin(a),.122*Math.cos(a),.082+i*.006,.135,.264,-a);}c('red',0,0,.185,.060);break;
    case 'Cassette Reliquary':b('blue',0,0,.096,.75,.48,.13);b('ink',0,-.026,.172,.625,.26,.035);
      for(const s of [-1,1]){r('ivory',s*.171,.008,.208,.090,.027);c('chrome',s*.171,.008,.209,.034);}b('paper',0,.161,.18,.55,.061,.023);break;
    case 'Mirror Shard Brooch':for(let i=-1;i<=1;i++)f(i?'blue':'chrome',i*.102,i===0?.071:0,.1+i*.016,.206,.419,-i*.46,[[0,.5],[.5,-.17],[-.44,-.5]]);o('gold',0,-.079,.158,.047,.061,.05);break;
    case 'Flight Case Mini':b('ink',0,0,.09,.81,.61,.25);for(const s of [-1,1])for(const k of [-1,1])b('chrome',s*.334,k*.238,.223,.136,.102,.054);b('chrome',0,.038,.229,.72,.025,.015);for(const s of [-1,1])r('chrome',s*.13,.043,.25,.050,.015);break;
    case 'Velvet Queue Coil':for(const s of [-1,1])r('gold',s*.274,.21,.09,.062,.022);for(let i=0;i<2;i++)l('red',[[-.275,.21,.10],[-.275,-.084-i*.063,.155],[-.069,-.207-i*.075,.17],[.199,-.14-i*.057,.148],[.275,.20,.1]],.036);break;
    case 'House Ledger':b('gold',0,0,.122,.633,.79,.164);b('ink',-.031,.006,.222,.642,.821,.075,-.07);b('red',-.277,.004,.26,.072,.754,.037,-.07);for(let i=0;i<4;i++)b('gold',-.107+i*.071,.064,.271,.014,.146,.013,-.09);b('gold',0,.076,.279,.29,.019,.012,.29);break;
    default:throw Error(name);
  }
}
function legs(name,t){
  const {b,o,r,c,l,f,bars,key}=t;
  switch(name){
    case 'Bus Transfer Clip':for(let i=-1;i<=1;i++)f(i?'paper':'ivory',i*.093,-.045,.106+(i+1)*.022,.209,.493,-i*.30);b('chrome',0,.132,.178,.317,.067,.043);break;
    case 'Chalk Bag':o('brown',0,-.124,.118,.252,.273,.136);r('ivory',0,.086,.13,.147,.023,1,.45);l('paper',[[.117,.093,.155],[.185,.063,.197],[.21,-.064,.195]],.018);break;
    case 'Breaktime Rag':f('blue',0,-.093,.117,.40,.60,.17);f('ivory',.064,-.09,.158,.144,.54,.18);b('chrome',0,.111,.179,.43,.060,.047);break;
    case 'Locker Tag':r('chrome',0,.179,.089,.079,.022);f('red',0,-.072,.115,.373,.409,-.10);b('ivory',0,-.058,.154,.034,.162,.013,.17);break;
    case 'Hem Clamps':for(const s of [-1,1]){o('chrome',s*.13,.013,.109,.09,.165,.065,s*.12);b('ink',s*.13,.035,.178,.10,.022,.02);}break;
    case 'House Keys':b('red',0,.128,.089,.454,.092,.067);for(const [x,y,m,d] of [[-.149,.10,'gold',-.083],[.005,.073,'chrome',0],[.15,.090,'gold',.061]])key(x,y,.152,m,d);break;
    case 'Tip Jar Holster':o('blue',0,-.002,.113,.243,.284,.176);for(const s of [-1,1])b('brown',s*.134,-.029,.259,.066,.412,.045,s*.17);b('brown',0,-.17,.261,.379,.074,.055);r('chrome',0,.174,.172,.19,.023,1,.39);break;
    case 'Patent Garter':for(let i=-2;i<=2;i++)o('ink',i*.092,0,.083,.081,.134,.067);b('chrome',0,0,.164,.166,.14,.055);b('red',0,0,.199,.094,.073,.019);break;
    case 'Chrome Playlist':b('chrome',0,0,.11,.444,.594,.09);b('ink',0,.044,.168,.335,.362,.039);bars(0,.15,.197,3,.246,'mint');for(let i=-1;i<=1;i++)b('ink',i*.085,-.196,.165,.040,.055,.015);break;
    case 'Double Zero Counter':b('red',0,0,.079,.725,.447,.151);for(const s of [-1,1]){o('ivory',s*.145,.009,.176,.134,.161,.099);r('ink',s*.145,.009,.272,.059,.014,.73,1.27);}b('gold',0,-.153,.216,.62,.038,.036);break;
    default:throw Error(name);
  }
}
function feet(name,t){
  const {b,o,r,c,l,f,bars,bell}=t;
  switch(name){
    case 'Lace Receipt':f('ivory',0,-.041,.096,.319,.591,-.20);bars(-.015,.048,.143,3,.195);b('chrome',0,.103,.148,.392,.051,.052);break;
    case 'Gum Tab':b('chrome',0,-.021,.058,.442,.265,.090);o('pink',0,.047,.125,.274,.148,.10);o('pink',.11,-.085,.126,.082,.131,.073);break;
    case 'Bottle Opener Tag':f('brown',0,.105,.055,.164,.271);r('chrome',0,-.09,.107,.14,.038,.78,1.1);b('chrome',.062,-.091,.112,.098,.041,.048);break;
    case 'Lane Number':b('red',0,0,.092,.586,.291,.100);l('ivory',[[-.075,.085,.152],[.058,.081,.152],[-.024,-.088,.152]],.023);for(const s of [-1,1])c('chrome',s*.238,0,.149,.021);break;
    case 'Spare Change':for(let i=-1;i<=1;i++)b(i?'blue':'ivory',i*.044,.078,.07,.042,.296,.066,-.09);r('gold',0,-.104,.12,.15,.043);break;
    case 'Cash Drawer Bell':bell('chrome');for(const s of [-1,1])b('gold',s*.318,-.033,.08,.053,.252,.086,s*.10);break;
    case 'Curb Reflector':b('chrome',0,0,.099,.61,.347,.11);for(let i=-2;i<=2;i++)f(i%2?'amber':'paper',i*.10,.015,.176,.117,.252,i*.10,[[0,.5],[.5,0],[0,-.5],[-.5,0]]);break;
    case 'Disc Spindle':for(let i=0;i<3;i++){const a=i*2.094;l('chrome',[[0,0,.064],[.22*Math.cos(a),.22*Math.sin(a),.075],[.236*Math.cos(a),.236*Math.sin(a),.149]],.022);}
      for(const [rad,m] of [[.154,'purple'],[.119,'mint'],[.083,'pink']])r(m,0,0,.159,rad,.020);break;
    case 'Pearl Spill':for(const [x,y,v] of [[-.131,.025,.104],[.014,-.095,.133],[.144,.057,.076]])o('ivory',x,y,.13,v,v*1.03,v);l('gold',[[-.20,.082,.071],[0,-.076,.102],[.187,.083,.08]],.019);break;
    case 'Last Call Hourglass':for(const s of [-1,1])l('gold',[[s*.133,-.216,.11],[s*.188,0,.11],[s*.133,.216,.11]],.019);
      for(const s of [-1,1]){f('blue',0,s*.103,.102,.231,.205,s>0?Math.PI:0,[[0,.5],[.5,-.5],[-.5,-.5]]);b('gold',0,s*.224,.105,.315,.049,.123);}f('red',0,-.158,.154,.151,.077,0,[[0,.5],[.5,-.5],[-.5,-.5]]);break;
    default:throw Error(name);
  }
}
const sculptors={head,arms,torso,legs,feet};
export function accessoryModel(item){
  const root=new Group(),anchor=joint('accessory'),geo=new Group(),t=bench(geo);
  const scale={head:.25,arms:.216,torso:.32,legs:.258,feet:.194}[item.slot];
  const crown=item.socket==='crown';
  if(crown)t.b('ink',0,-.03,0,.55,.13,.24);
  else if(item.socket==='wrist'||item.socket==='ankle'){
    t.r(item.slot==='arms'?'ink':'brown',0,0,0,.294,.043,1,.85);
  }else t.b('ink',0,0,-.058,.31,.225,.24);
  sculptors[item.slot](item.name,t);
  if(item.socket==='back')geo.rotation.y=Math.PI;
  if(item.socket==='thigh')geo.rotation.y=.77;
  if(item.socket==='ankle')geo.rotation.y=-.75;
  if(crown&&item.name==='Call Bell')geo.position.y=.046;
  if(item.socket==='wrist'){geo.position.z=.059;}
  geo.scale.setScalar(scale);geo.updateMatrix();
  for(const mesh of [...geo.children]){mesh.applyMatrix4(geo.matrix);anchor.add(mesh);}
  finish(anchor);root.add(anchor);root.name=item.id;return root;
}
