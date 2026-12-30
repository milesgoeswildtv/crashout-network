// All dimensions are in the local space of an articulated body segment.
import { block, cloth, disc, line, oval, panel, ring } from './sculpt.mjs';
import { ticket } from './body.mjs';
const triangle=[[-.5,-.5],[.5,-.5],[-.22,.5]];
const folded=[[-.5,.5],[.36,.5],[.5,.22],[.45,-.5],[-.44,-.4]];
function tools(g,p){
  const slab=(m,x,y,z,w,h,d,a=0)=>block(g,p[m],[x,y,z],[w,h,d],.006,[0,0,a]);
  const gem=(m,x,y,z,w,h,d,a=0)=>oval(g,p[m],[x,y,z],[w,h,d],[0,0,a]);
  const coin=(m,x,y,z,r)=>disc(g,p[m],[x,y,z],r,.013);
  const rim=(m,x,y,z,r,t=.007)=>ring(g,p[m],[x,y,z],r,t);
  const patch=(m,x,y,z,w,h,a=0,shape=folded)=>panel(g,p[m],[x,y,z],shape.map(([u,v])=>[u*w,v*h]),.009,[0,0,a]);
  const sew=(m,points,r=.006)=>line(g,p[m],points,r);
  return {slab,gem,coin,rim,patch,sew};
}
function head(g,p,design){
  const {slab,gem,coin,rim,patch,sew}=tools(g,p);
  switch(design){
    case 'corner-store':
      cloth(g,p.light,[[.45,.244,.202],[.48,.268,.22],[.51,.253,.211],[.57,.191,.161]],.82);
      for(const [x,y,k] of [[-.12,.49,.10],[.0,.54,.126],[.12,.515,.11],[.15,.42,.061]])gem('accent',x,y,.121,k,k*1.08,.098);break;
    case 'closing-time':
      coin('panel',.131,.28,.174,.107);coin('accent',.131,.28,.191,.095);
      for(const a of [-.9,0,.9,1.8,2.7])sew('light',[[.131,.28,.203],[.131+Math.sin(a)*.077,.28+Math.cos(a)*.077,.203]],.0035);break;
    case 'lost-property':
      cloth(g,p.shell,[[.44,.245,.207,-.026],[.49,.274,.221,-.035],[.58,.233,.185,-.058],[.66,.13,.109,-.078]],.89,.09);
      coin('metal',-.095,.345,.232,.061);coin('ink',-.096,.361,.242,.017);patch('ink',-.096,.334,.242,.029,.04,0,triangle);break;
    case 'soundcheck':
      gem('metal',0,.50,.096,.235,.134,.121);
      for(let i=-3;i<=3;i++)slab('ink',i*.05,.503,.206-Math.abs(i)*.010,.006,.115,.009,.23);
      for(const s of [-1,1])gem('accent',s*.198,.278,.098,.073,.09,.085);break;
    case 'house-laundry': case 'afterparty-aquarium':{
      const tank=design==='afterparty-aquarium',r=tank?.168:.115,x=tank?0:-.09;
      coin('metal',x,.36,.197,r);gem('accent',x,.36,.211,r*.86,r*.86,.048);
      rim('light',x,.36,.244,r*.89,.009);gem('ink',x+.015,.36,.255,r*.36,r*.49,.012);
      for(let j=0;j<(tank?5:3);j++)gem('light',x-.04+j*.017,.385+Math.sin(j)*.015,.254,.007,.011,.008);break;}
    case 'late-fare':
      slab('panel',0,.46,.171,.35,.076,.058,-.08);
      for(const s of [-1,1]){coin('metal',s*.11,.353,.218,.061);coin('accent',s*.11,.353,.233,.047);}break;
    case 'flypost':
      for(const [x,y,m,a] of [[-.058,.413,'ink',.12],[-.084,.421,'accent',-.11],[-.115,.409,'light',.07]])patch(m,x,y,.22+(m==='light'?.023:0),.206,.242,a);
      for(let i=0;i<3;i++)slab('panel',-.109,.444-i*.024,.261,.112-i*.017,.009,.004,-.09);break;
    case 'rental-lane':
      gem('light',-.090,.573,.056,.094,.128,.098,-.22);gem('light',-.134,.685,.060,.052,.064,.059,-.21);
      slab('shell',-.120,.63,.102,.074,.017,.048,-.24);break;
    case 'all-nighter':
      gem('light',0,.488,.114,.224,.092,.091);gem('panel',-.023,.495,.183,.174,.057,.045);
      patch('ink',.148,.475,.201,.045,.052,.3,triangle);break;
    case 'soft-launch':
      coin('ink',.13,.307,.178,.107);
      for(const r of [.053,.071,.089])rim('panel',.13,.307,.191,r,.0025);
      patch('shell',.186,.36,.186,.10,.10,.23,triangle);break;
    case 'green-room':
      gem('metal',0,.548,.017,.138,.072,.133);gem('light',0,.626,.017,.136,.13,.132);
      for(const s of [-1,1])slab('shell',s*.103,.383,.231,.139,.030,.015,s*.19);break;
    case 'velvet-rope':
      gem('metal',0,.363,.13,.208,.22,.063);
      for(const s of [-1,1])gem('ink',s*.088,.37,.189,.038,.023,.012);
      sew('shell',[[-.209,.424,.151],[-.095,.343,.217],[.042,.293,.221],[.19,.308,.163]],.022);break;
    case 'pirate-signal':
      slab('panel',0,.399,.146,.439,.195,.135,.035);
      for(const s of [-1,1]){slab('ink',s*.106,.407,.221,.173,.106,.020);slab('accent',s*.106,.410,.236,.13,.022,.007);for(let j=0;j<4;j++)slab('metal',s*.106+(j-1.5)*.031,.431,.235,.004,.020,.007);}break;
    case 'funeral-guest':
      gem('ink',-.091,.382,.177,.14,.108,.052,-.13);
      for(let i=0;i<5;i++)sew('panel',[[-.20+i*.031,.506,.173],[-.217+i*.029,.387,.219],[-.193+i*.031,.279,.202]],.005);
      for(let i=0;i<3;i++)sew('metal',[[-.206,.445-i*.042,.208],[-.14,.429-i*.042,.227],[-.082,.44-i*.042,.216]],.003);break;
    case 'mirror-ball-debt':
      for(let i=0;i<7;i++){
        const a=i*Math.PI/4;panel(g,i%3?p.accent:p.metal,[-.09,.365,.234],[[0,0],[.115*Math.cos(a),.115*Math.sin(a)],[.115*Math.cos(a+.73),.115*Math.sin(a+.73)]],.011,[0,.05*(i%3),0]);}break;
  }
}
function arms(g,p,design,s){
  const {slab,gem,coin,rim,patch,sew}=tools(g,p);
  switch(design){
    case 'corner-store':for(const k of [-1,1]){gem('light',k*.043,-.183,.086,.033,.062,.036);rim('panel',k*.043,-.169,.115,.018,.004);}break;
    case 'closing-time':patch('light',s*.069,-.195,.067,.108,.211,-s*.13);slab('accent',s*.071,-.259,.083,.089,.012,.009,-s*.13);break;
    case 'lost-property':cloth(g,s===1?p.shell:p.ink,[[-.285,.096,.101],[-.221,.108,.110],[s===1?-.037:-.174,.103,.104]],.83,s===1?.12:.012);break;
    case 'soundcheck':for(const r of [.044,.059,.073])rim('ink',s*.027,-.154,.103,r,.005);slab('metal',s*.029,-.201,.12,.04,.024,.015);break;
    case 'house-laundry':for(const k of [-1,1]){slab('light',k*.04,-.198,.093,.026,.101,.026,k*.12);slab('metal',k*.04,-.19,.109,.029,.012,.007);}break;
    case 'late-fare':sew('accent',[[-.075,-.129,.062],[-.036,-.217,.114],[.04,-.235,.105],[.079,-.131,.061]],.009);slab('metal',0,-.228,.116,.043,.025,.016);break;
    case 'flypost':for(let i=-3;i<=3;i++)patch(i%2?'light':'shell',i*.023,-.242,.088-Math.abs(i)*.005,.027,.076+(i%3)*.013,i*.055,triangle);break;
    case 'rental-lane':slab('light',0,-.146,.092,.135,.135,.014);for(let i=-1;i<=1;i++){slab('shell',i*.041,-.146,.104,.006,.121,.005);slab('shell',0,-.146+i*.041,.104,.121,.006,.005);}break;
    case 'all-nighter':for(const k of [-1,1]){patch(k<0?'light':'accent',k*.035,-.188,.094,.066,.099,k*.11);slab('panel',k*.035,-.169,.111,.04,.008,.007);}break;
    case 'soft-launch':for(let i=0;i<4;i++)cloth(g,i%2?p.shell:p.accent,[[-.277+i*.024,.096,.098],[-.267+i*.024,.097,.099]],.86,.005);break;
    case 'green-room':for(let i=-2;i<=2;i++)gem('shell',i*.037,-.16,.073-Math.abs(i)*.008,.026,.102,.032,i*.06);slab('metal',0,-.244,.093,.147,.025,.018);break;
    case 'velvet-rope':for(let i=0;i<2;i++)sew(i?'shell':'metal',[[-.068,-.112,.075],[-.051,-.203-i*.025,.108],[.023,-.214-i*.019,.118],[.069,-.145,.071]],.009);break;
    case 'pirate-signal':for(let i=0;i<5;i++)cloth(g,p.accent,[[-.235+i*.044,.108,.11],[-.221+i*.044,.109,.109]],.94,.008);break;
    case 'funeral-guest':for(let i=-2;i<=2;i++)gem(i%2?'panel':'metal',i*.031,-.249,.075,.021,.031,.021);patch('ink',0,-.166,.095,.117,.13,.05);break;
    case 'afterparty-aquarium':for(let i=0;i<4;i++)patch(i%2?'accent':'light',s*(.08+i*.018),-.181+i*.014,.054,.064,.164,-s*(.31+i*.14),triangle);break;
    case 'mirror-ball-debt':for(let i=0;i<3;i++){patch('metal',(i-1)*.049,-.092,.084,.062,.113,(i-1)*.28,triangle);patch('accent',(i-1)*.049,-.09,.096,.050,.091,(i-1)*.28,triangle);}break;
  }
}
function torso(g,p,design){
  const {slab,gem,coin,rim,patch,sew}=tools(g,p);
  switch(design){
    case 'corner-store':
      cloth(g,p.shell,[[-.075,.267,.162],[.028,.288,.172],[.39,.292,.184],[.472,.33,.152]],.63,.07);
      slab('metal',0,.233,.185,.014,.379,.016);rim('metal',.021,.335,.206,.029);break;
    case 'closing-time':
      for(const s of [-1,1])patch('panel',s*.112,.004,.145,.206,.185,s*.10);
      for(let i=0;i<4;i++)coin('metal',.016,.105+i*.07,.173,.012);break;
    case 'lost-property':
      cloth(g,p.shell,[[.008,.249,.159],[.050,.258,.173],[.36,.284,.184],[.453,.312,.154]],.88,.12);
      slab('panel',.116,.275,.168,.149,.127,.024,-.07);ticket(g,p,.120,.283,.194,.125,-.07);break;
    case 'soundcheck':
      for(const s of [-1,1]){slab('ink',s*.128,.263,.159,.154,.178,.048,s*.09);for(const x of [-.032,.032])for(const y of [.219,.284])rim('metal',s*.128+x,y,.186,.017,.0045);}break;
    case 'house-laundry':
      for(let i=0;i<4;i++)coin('light',-.02,.09+i*.080,.175,.015);
      slab('panel',.139,.229,.147,.152,.135,.025);for(let i=0;i<4;i++){slab('metal',.09+i*.032,.229,.164,.004,.116,.004);gem('accent',.095+i*.029,.198+(i%2)*.026,.172,.016,.012,.010);}break;
    case 'late-fare':
      for(let i=0;i<7;i++)patch(i%2?'shell':'accent',(i%4-1.5)*.092,.177+Math.floor(i/4)*.096,.157,.04,.063,-.4,triangle);
      slab('panel',.14,.346,.149,.143,.111,.031);for(let i=0;i<3;i++)patch(i%2?'accent':'light',.109+i*.032,.387,.174,.038,.074,i*.09);break;
    case 'flypost':
      for(let i=0;i<4;i++)patch(['panel','light','accent','shell'][i],-.160+i*.093,.323+(i%2)*.029,.171+i*.004,.134,.22,-.18+i*.10);
      slab('ink',-.066,.327,.202,.13,.015,.005,-.08);break;
    case 'rental-lane':
      for(const s of [-1,1]){patch('light',s*.087,.49,.15,.143,.165,-s*.27,triangle);slab('accent',s*.157,.284,-.148,.039,.245,.024,s*.06);}
      for(let i=0;i<3;i++)coin('light',0,.116+i*.084,.171,.011);break;
    case 'all-nighter':for(let i=0;i<3;i++){gem('shell',0,.129+i*.114,.124,.251,.076,.077);sew('light',[[-.196,.092+i*.114,.166],[0,.083+i*.114,.182],[.196,.093+i*.114,.167]],.005);}break;
    case 'soft-launch':
      slab('panel',0,.393,.158,.363,.149,.037);slab('ink',0,.411,.181,.143,.052,.011);slab('metal',0,.427,.190,.122,.009,.007);
      for(const s of [-1,1])slab('accent',s*.162,.206,.145,.115,.086,.019,s*.16);break;
    case 'green-room':for(let i=0;i<3;i++){gem('shell',0,.112+i*.109,.135,.222,.084,.073);coin('metal',0,.127+i*.109,.210,.022);sew('panel',[[-.124,.17+i*.109,.18],[0,.127+i*.109,.205],[.123,.165+i*.109,.18]],.006);}break;
    case 'velvet-rope':
      for(const s of [-1,1])patch('ink',s*.105,.409,.163,.141,.231,-s*.28,triangle);
      for(let i=0;i<2;i++){coin('metal',-.052,.188+i*.085,.178,.018);coin('metal',.052,.188+i*.085,.178,.018);sew('metal',[[-.052,.188+i*.085,.185],[0,.174+i*.085,.192],[.052,.188+i*.085,.185]],.009);}break;
    case 'pirate-signal':slab('panel',-.047,.295,.167,.361,.239,.07,-.09);slab('ink',-.082,.324,.211,.216,.059,.016,-.09);
      for(let i=0;i<6;i++)slab('accent',-.156+i*.03,.322+i*.003,.223,.008,.034,.008);
      for(let i=0;i<2;i++)coin('metal',.062,.261+i*.081,.217,.025);break;
    case 'funeral-guest':
      for(const s of [-1,1])for(let i=0;i<2;i++)gem(i?'panel':'ink',s*(.117-i*.041),.421-i*.035,.157,.049,.107,.028,-s*.57);
      patch('light',.138,.235,.161,.116,.068,.14);patch('ink',.138,.216,.177,.13,.071,.14);break;
    case 'afterparty-aquarium':
      for(const s of [-1,1])for(let i=0;i<3;i++){gem('accent',s*.149,.135+i*.091,.122,.106,.058,.064);gem('light',s*.167,.152+i*.091,.179,.025,.008,.008);}break;
    case 'mirror-ball-debt':
      for(const s of [-1,1])for(let i=0;i<4;i++){
        const w=.087-i*.013;slab('metal',s*(.264-i*.045),.444-i*.048,.124+i*.013,w,w,.018,-s*.32);
        slab('accent',s*(.264-i*.045),.444-i*.048,.136+i*.013,w*.81,w*.81,.008,-s*.32);}break;
  }
}
function legs(g,p,design,s,bone){
  const {slab,gem,patch,sew}=tools(g,p);
  if(bone==='shin'){
    switch(design){
      case 'closing-time':for(let i=0;i<3;i++)cloth(g,i%2?p.accent:p.shell,[[-.27+i*.020,.112,.12],[-.255+i*.020,.111,.119]],.79,.07);break;
      case 'late-fare':for(let i=-2;i<=2;i++)patch(i%2?'shell':'accent',i*.035,-.221,.096,.032,.097,i*.09);break;
      case 'green-room':for(let i=0;i<3;i++)patch(i%2?'panel':'shell',s*(.052+i*.026),-.158,.075-i*.012,.08,.237,i*s*.14);break;
      case 'velvet-rope':slab('accent',s*.08,-.138,.079,.017,.264,.016);for(let i=-1;i<=1;i++)slab('metal',s*.08+i*.014,-.274,.088,.008,.046,.009,i*.12);break;
      case 'mirror-ball-debt':for(let i=0;i<4;i++)patch(i%2?'metal':'accent',s*(.008+i*.023),-.218,.104,.054,.186,-s*i*.17,triangle);break;
      default:break;
    }return;
  }
  if(bone!=='thigh')return;
  switch(design){
    case 'corner-store':slab('shell',s*.045,-.144,.107,.179,.174,.056);sew('metal',[[s*.107,-.074,.129],[s*.083,-.047,.15],[s*.030,-.075,.148]],.008);break;
    case 'closing-time':case 'velvet-rope':slab(design==='velvet-rope'?'accent':'shell',s*.095,-.159,.084,.022,.276,.017);break;
    case 'lost-property':if(s===1){patch('shell',0,-.165,.118,.175,.169,.10);for(let i=-1;i<=1;i++){slab('panel',i*.045,-.16,.134,.009,.129,.006,.1);slab('accent',0,-.16+i*.036,.136,.137,.008,.007,.1);}}break;
    case 'soundcheck':for(let i=-3;i<=3;i++)slab('shell',i*.022,-.248,.107,.016,.102,.021);break;
    case 'house-laundry':for(let i=-2;i<=2;i++)patch(i%2?'shell':'accent',i*.033,-.189,.113,.038,.149,i*.16,triangle);break;
    case 'late-fare':case 'soft-launch':if(s===1){patch('accent',.041,-.109,.115,.154,.162,.10);patch('shell',.041,-.149,.13,.159,.111,.08);}break;
    case 'flypost':for(let i=0;i<3;i++)slab(i%2?'light':'accent',0,-.099-i*.067,.119,.194,.041,.015,-s*.32);break;
    case 'rental-lane':for(let i=0;i<3;i++)patch('light',(i-1)*.042,-.157+(i%2)*.034,.126,.029,.041,0,triangle);break;
    case 'all-nighter':for(let i=-2;i<=2;i++)slab(i%2?'light':'shell',i*.039,-.037,.13,.037,.034,.01);if(s===1)ticket(g,p,.062,-.104,.139,.119,.22);break;
    case 'green-room':patch('shell',s*.078,-.158,.092,.134,.265,s*.13);break;
    case 'pirate-signal':slab('metal',s*.066,-.168,.119,.059,.222,.017);for(let i=0;i<6;i++)slab('ink',s*.066,-.078-i*.034,.13,.039,.009,.006);break;
    case 'funeral-guest':patch('ink',s*.061,-.139,.111,.184,.32,-s*.20);sew('metal',[[s*.014,-.001,.143],[s*.033,-.144,.131],[s*.071,-.279,.116]],.004);break;
    case 'afterparty-aquarium':for(let i=0;i<3;i++)gem('accent',s*.067,-.092-i*.062,.115,.070,.019,.017,-s*.29);break;
    default:break;
  }
}
function feet(g,p,design,s){
  const {slab,gem,coin,rim,patch,sew}=tools(g,p);
  switch(design){
    case 'corner-store':slab('shell',0,-.020,.149,.222,.053,.102);coin('metal',s*.08,-.026,.198,.017);
      for(let i=-2;i<=2;i++)slab('panel',i*.039,-.125,.24,.015,.032,.026);break;
    case 'closing-time':gem('ink',0,-.054,.13,.139,.083,.143);for(let i=-2;i<=2;i++)slab('accent',i*.046,-.135,.24,.025,.017,.023);break;
    case 'lost-property':if(s===1){gem('panel',0,-.054,.166,.122,.061,.104);for(let i=0;i<3;i++)slab('light',0,.004,.071+i*.025,.082,.008,.01,-.18);}else slab('shell',0,-.026,.141,.218,.026,.057);break;
    case 'soundcheck':for(const k of [-1,1])for(const z of [-.11,.213])slab('metal',k*.095,-.095,z,.057,.067,.057,k*.13);break;
    case 'house-laundry':for(let i=0;i<4;i++)cloth(g,i%2?p.shell:p.light,[[.025+i*.018,.103,.103],[.037+i*.018,.104,.104]],.94,.04);slab('accent',0,-.101,-.117,.160,.093,.06);break;
    case 'late-fare':slab('accent',0,-.112,-.10,.208,.089,.093);for(let i=0;i<2;i++)slab('light',0,-.011,.100+i*.041,.13,.011,.024,-.15);break;
    case 'flypost':for(const k of [-1,1])patch(k>0?'accent':'light',k*.058,-.048,.246,.115,.078,k*.42,triangle);break;
    case 'rental-lane':gem(s===1?'shell':'light',0,-.061,.16,.129,.060,.112);slab('light',0,.022,.091,.088,.048,.035);slab('ink',0,.022,.115,.012,.029,.009,.12);break;
    case 'all-nighter':gem('ink',0,-.045,.15,.134,.065,.12);slab('metal',0,-.102,-.126,.195,.043,.052);break;
    case 'soft-launch':slab('accent',0,-.113,-.124,.146,.094,.059);patch('metal',s*.058,-.108,-.16,.05,.088,s*.26,triangle);break;
    case 'green-room':for(let i=0;i<3;i++)slab(i%2?'panel':'metal',0,-.147+i*.024,-.130,.129+i*.005,.022,.057);break;
    case 'velvet-rope':slab('ink',0,-.065,.20,.22,.071,.11);slab('metal',0,-.131,-.123,.163,.067,.064);break;
    case 'pirate-signal':for(let i=0;i<2;i++)sew(i?'metal':'accent',[[-.089,-.085,-.09],[-.065,-.12-i*.012,-.148],[.053,-.118,-.154],[.10,-.064,-.10]],.012);break;
    case 'funeral-guest':for(let i=0;i<6;i++)gem('panel',.032*Math.sin(i*1.047),-.113+.032*Math.cos(i*1.047),-.144,.023,.024,.019);break;
    case 'afterparty-aquarium':for(let i=0;i<3;i++)patch(i%2?'light':'accent',s*(.083+i*.017),-.014+i*.018,-.104,.076,.118,s*(.24+i*.19),triangle);break;
    case 'mirror-ball-debt':for(let i=0;i<3;i++)slab(i%2?'metal':'accent',i%2?.022:0,-.145+i*.031,-.119,.139,.030,.10,(i-1)*.12);break;
  }
}
export function wardrobeDetails(g,p,slot,bone,s,look){
  if(slot==='head')head(g,p,look.cut);
  if(slot==='torso')torso(g,p,look.cut);
  if(slot==='arms'&&bone==='forearm')arms(g,p,look.cut,s);
  if(slot==='legs')legs(g,p,look.cut,s,bone);
  if(slot==='feet')feet(g,p,look.cut,s);
}
