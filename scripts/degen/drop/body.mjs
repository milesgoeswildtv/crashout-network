import { Group } from 'three';
import { block, cloth, die, disc, finish, joint, line, oval, palette, panel, pip, ring, wheel } from './sculpt.mjs';

const lapel=[[-.112,.06],[-.050,.092],[.023,.019],[.089,-.122],[.004,-.073],[-.060,-.020]];
function ticket(g,p,x,y,z,width=.16,angle=-.14){
  const h=width*.64,outline=[[-.5,-.5],[.45,-.5],[.5,-.38],[.45,-.24],[.5,-.08],[.46,.04],[.5,.21],[.46,.34],[.5,.5],[-.5,.5],[-.47,.29],[-.5,.19],[-.45,.03],[-.5,-.1]];
  panel(g,p.light,[x,y,z],outline.map(([a,b])=>[a*width,b*h]),.006,[.04,-.08,angle]);
  for(let i=0;i<5;i++)block(g,p.ink,[x+(i-2)*width*.072,y+(i-2)*angle*.007,z+.010],[width*(i%2?.018:.030),h*.30,.003],0,[0,0,angle]);
}
function face(g,p,look){
  const square=look.cut==='vest';
  cloth(g,p.face,[[-.063,.091,.093],[.027,.139,.132],[.10,.198,.173],[.205,.224,.191],[.385,.261,.20],[.50,.235,.187],[.605,.179,.145],[.65,.084,.081]],square?.64:.88,0);
  for(const side of [-1,1]){
    oval(g,p.face,[side*.236,.32,-.005],[.057,.083,.062]);
    oval(g,p.accent,[side*.258,.319,.030],[.026,.046,.023]);
    oval(g,p.ink,[side*.101,.354,.178],[.077,.084,.041],[0,-side*.22,-side*.12]);
    oval(g,p.light,[side*.098,.356,.210],[.041,.051,.019]);
    oval(g,p.ink,[side*.092,.359,.230],[.025,.034,.010]);
    pip(g,p.light,side*.09-.006,.375,.241,.008);
    line(g,p.panel,[[side*.165,.427,.145],[side*.104,.452,.178],[side*.056,.432,.188]],.012);
  }
  oval(g,p.face,[0,.274,.197],[.041,.043,.038]);
  line(g,p.ink,[[-.066,.20,.160],[-.020,.175,.181],[.031,.181,.177],[.075,.207,.159]],.009);
}
function jacket(g,p,look){
  const coat=look.cut==='coat', oracle=look.cut==='oracle', spread=coat?.014:0;
  cloth(g,p.shell,[[-.066,.224+spread,.151],[.005,.249+spread,.166],[.112,.242,.153],[.233,.25,.169],
    [.365,.278,.17],[.447,.32,.154],[.489,.324,.139],[.541,.211,.11],[.573,.105,.10]],coat?.73:.83,coat?.046:.025);
  cloth(g,p.panel,[[.515,.116,.102],[.585,.125,.108],[.645,.093,.086]],.88,.014);
  for(const s of [-1,1]){
    panel(g,p.panel,[s*.111,.46,.145],lapel.map(([x,y])=>[s*x,y]),.020,[0,s*.24,0]);
    line(g,p.metal,[[s*.045,.338,.181],[s*.109,.445,.185],[s*.170,.499,.140]],.004);
  }
  if(oracle){wheel(g,p,0,.307,.183,.153);for(const s of [-1,1])panel(g,p.panel,[s*.186,.083,.133],[[-.044,.083],[.043,.092],[.054,-.088],[-.041,-.113]],.016,[0,s*.35,-s*.13]);}
  if(coat){
    for(let i=0;i<3;i++)for(const s of [-1,1])disc(g,i===1&&s===1?p.metal:p.ink,[s*.074,.088+i*.077,.168],.017,.012);
    for(const s of [-1,1])block(g,p.panel,[s*.185,.122,.139],[.111,.026,.030],.004,[0,s*.3,s*.22]);
  }
  if(look.cut==='vest'){
    panel(g,p.light,[0,.44,.145],[[-.094,.09],[.095,.09],[0,-.095]],.013);
    for(let i=0;i<3;i++)die(g,p,[.012,.12+i*.069,.177],.033,i*.12);
    for(const s of [-1,1])line(g,p.accent,[[s*.185,.083,.143],[s*.171,.147,.162],[s*.191,.280,.151]],.006);
  }
}
function sleeve(g,p,bone,s,look){
  const coat=look.cut==='coat', oracle=look.cut==='oracle';
  if(bone==='upper_arm'){
    cloth(g,p.shell,[[-.340,.088,.09],[-.27,.109,.105],[-.12,.117,.118],[-.034,.129,.126],[.045,.110,.105],[.081,.079,.073]],.88,coat?.061:.028);
    if(oracle)for(let i=0;i<3;i++)block(g,i===1?p.metal:p.panel,[s*.090,-.074-i*.064,.045],[.067,.048,.139],.012,[0,0,s*.13]);
  }else if(bone==='forearm'){
    cloth(g,p.shell,[[-.291,.077,.082],[-.241,.090,.092],[-.14,.100,.095],[-.041,.098,.097],[.025,.084,.084]],.82,.048);
    cloth(g,coat?p.panel:p.accent,[[-.287,.088,.086],[-.238,.101,.096],[-.204,.095,.093]],.8,.019);
  }else{
    oval(g,p.face,[0,-.055,.006],[.084,.109,.062]);oval(g,p.face,[-s*.061,-.050,.043],[.031,.061,.028],[.15,0,-s*.26]);
    for(let i=0;i<3;i++)line(g,p.panel,[[(i-1)*.026,-.09,.061],[(i-1)*.026,-.116,.055]],.003);
  }
}
function trousers(g,p,bone,s,profile,look){
  const coat=look.cut==='coat', oracle=look.cut==='oracle';
  if(bone==='hips'){
    cloth(g,p.panel,[[-.136,.196,.129],[-.073,.244,.156],[.024,.235,.153],[.077,.212,.136]],.8,.025);
    cloth(g,p.shell,[[.025,.239,.155],[.067,.227,.144]],.79,.01);block(g,p.metal,[0,.044,.150],[.065,.042,.014]);
  }else{
    const thigh=bone==='thigh',length=thigh?profile.thigh:profile.shin;
    cloth(g,p.panel,[[-length-.018,.091,.110],[-length+.04,.107,.110],[-length*.55,thigh?.135:.106,.117],[-.034,thigh?.150:.106,thigh?.140:.116],[.035,thigh?.136:.091,thigh?.124:.099]],coat?.79:.87,.052);
    line(g,p.shell,[[s*.084,.015,.081],[s*.102,-length*.43,.084],[s*.073,-length+.019,.079]],.004);
    if(thigh&&oracle){
      panel(g,p.shell,[0,-length*.45,.116],[[-.098,.104],[.088,.115],[.103,.019],[.060,-.103],[-.060,-.095]],.018);
      for(let i=0;i<3;i++)block(g,p.metal,[(i-1)*.052,-length*.43,.141],[.008,.133,.009],.003,[0,0,-s*.16]);
    }
  }
}
function shoe(g,p,s,look){
  const coat=look.cut==='coat';
  if(look.cut==='vest'||look.cut==='oracle'){
    cloth(g,p.sole,[[-.170,.119,.116,0,.146],[-.141,.135,.129,0,.145],[-.110,.13,.137,0,.128]],.76,0);
    if(look.cut==='vest') for(const z of [-.118,-.046]) die(g,p,[0,-.116,z],.100,.025);
  }else cloth(g,p.sole,[[-.170,.122,.187,0,.064],[-.150,.14,.21,0,.065],[-.105,.140,.206,0,.065]],.76,0);
  cloth(g,look.cut==='oracle'?p.ink:p.shell,[[-.111,.135,.203,0,.06],[-.065,.135,.205,0,.064],[-.026,.127,.173,0,.043],[.018,.105,.122,0,.008],[.068,.088,.095]],coat?.70:.82,.014);
  line(g,p.panel,[[-.096,-.050,.19],[-.073,-.029,.21],[.074,-.029,.21],[.097,-.05,.19]],.006);
  if(look.cut==='oracle'){
    oval(g,p.light,[0,-.115,-.123],[.041,.041,.041]);
    for(const x of [-.058,0,.058])line(g,p.metal,[[x,-.167,-.122],[x*1.10,-.112,-.172],[x,-.072,-.133]],.008);
  }
}
function opening(g,p,slot,bone,s,look){
  if(slot==='head'){
    if(look.cut==='coat'){
      cloth(g,p.shell,[[.45,.24,.199],[.503,.261,.212],[.581,.23,.193],[.64,.113,.106]],.82,.040);
      ticket(g,p,-.089,.371,.239,.203,-.22);disc(g,p.metal,[-.150,.416,.248],.012,.007);
    }else if(look.cut==='vest'){
      for(const j of [-1,1]){block(g,p.shell,[j*.117,.375,.190],[.196,.195,.068],.018,[0,0,j*.19]);die(g,p,[j*.117,.375,.226],.166,j*.19);line(g,p.shell,[[j*.202,.47,.175],[j*.115,.493,.202],[j*.026,.469,.212]],.020);}
      die(g,p,[.134,.535,.085],.099,-.24);
    }else{wheel(g,p,0,.414,.187,.213);panel(g,p.light,[0,.411,.240],[[-.027,-.020],[.076,.023],[-.010,.015]],.007);oval(g,p.face,[0,.203,.199],[.117,.057,.024]);line(g,p.ink,[[-.070,.202,.218],[-.017,.180,.222],[.053,.205,.222]],.006);}
  }
  if(slot==='arms'&&bone==='forearm'){
    if(look.cut==='coat'){for(const k of [0,1])ring(g,p.metal,[s*.046,-.210+k*.052,.085],.028,.006,[.83,1,1]);}
    if(look.cut==='vest'){cloth(g,p.panel,[[-.277,.112,.107],[-.222,.103,.097],[-.121,.082,.09]],.85,.01);for(let i=0;i<3;i++)pip(g,p.light,(i-1)*.040,-.23,.09,.009);}
    if(look.cut==='oracle')for(let i=-2;i<=2;i++)panel(g,i%2?p.shell:p.metal,[i*.028,-.208,.083],[[-.026,.034],[.026,.034],[.012,-.049],[-.013,-.049]],.013,[0,0,i*-.19]);
  }
  if(slot==='legs'&&bone==='thigh'){
    if(look.cut==='coat'&&s===1){block(g,p.shell,[.026,-.162,.116],[.163,.152,.044]);panel(g,p.shell,[.027,-.119,.149],[[-.081,.024],[.081,.024],[0,-.041]],.009);disc(g,p.metal,[.026,-.154,.16],.009,.006);}
    if(look.cut==='vest')for(let i=0;i<3;i++)pip(g,p.accent,s*.023+(i%2)*.049,-.107-i*.051,.131,.020);
  }
  if(slot==='feet'){
    if(look.cut==='coat')for(let i=0;i<3;i++)block(g,p.metal,[(i-1)*.050,-.023,.156],[.026,.009,.049],.003,[.18,0,.1]);
    if(look.cut==='vest'){block(g,p.ink,[0,-.029,.13],[.151,.016,.04]);}
  }
}
export function bodyModel(item,look,standard,details=opening){
  const root=new Group();root.name=item.id;
  const p=palette(look);
  for(const name of standard.segments[item.slot]){
    const g=joint(name),[bone,side]=name.split('.'),s=side==='L'?1:-1;
    if(item.slot==='head')face(g,p,look);
    if(item.slot==='torso')jacket(g,p,look);
    if(item.slot==='arms')sleeve(g,p,bone,s,look);
    if(item.slot==='legs')trousers(g,p,bone,s,standard.profiles[item.profile],look);
    if(item.slot==='feet')shoe(g,p,s,look);
    details(g,p,item.slot,bone,s,look,item);finish(g);root.add(g);
  }
  return root;
}
export { ticket };
