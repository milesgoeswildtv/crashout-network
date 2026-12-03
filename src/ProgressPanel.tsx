import { useMotion } from './motion/Motion';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Award, RefreshCw, Trophy, Users, Plus, Lock } from 'lucide-react';
import { supabase } from './lib';
import { requestError, useHangout } from './hangout';
import useListedGames from './useListedGames';
type Role='player'|'moderator'|'admin'|'superadmin';
type Achievement={id:string;scope:'network'|'game';game_key:string|null;code:string;name:string;description:string;category:string;icon_key:string;target_count:number;progress_count:number;awarded_at:string|null};
type Progress={network_players:number;network_friendships:number;available_achievements:number;earned_achievements:number;achievements:Achievement[]};
const blank={scope:'network',game:'',code:'',name:'',description:'',category:'milestone',icon:'trophy',target:'1',active:false};
export default function ProgressPanel({session,role}:{session:any;role:Role}){
 const [data,setData]=useState<Progress|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[form,setForm]=useState(blank);
 async function load(){if(!supabase||!session)return;setBusy(true);setError('');try{const{data,error}=await supabase.rpc('get_network_progress');if(error)throw error;setData(data as Progress)}catch(e){setError(e instanceof Error?e.message:'Could not load progress.')}finally{setBusy(false)}}
 useEffect(()=>{load()},[session?.user?.id]);
 async function save(e:FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');setMessage('');try{const{error}=await supabase.rpc('admin_save_achievement',{p_id:null,p_scope:form.scope,p_game_key:form.scope==='game'?form.game:null,p_code:form.code.trim().toLowerCase(),p_name:form.name.trim(),p_description:form.description,p_category:form.category,p_icon_key:form.icon,p_target_count:Number(form.target),p_active:form.active});if(error)throw error;setMessage('Achievement definition saved. Awards can only come from trusted game-service events.');setForm(blank);await load()}catch(e){setError(e instanceof Error?e.message:'Could not save achievement.')}finally{setBusy(false)}}
 const motion = useMotion()?.engine;
 const progress = useRef<HTMLElement>(null);
 const awards = useRef<{ player: string; ids: Set<string> }>();
 const player: string | undefined = session?.user?.id;
 useEffect(() => {
   if (!player || !data) return;
   const ids = new Set(data.achievements.filter(award => award.awarded_at).map(award => award.id));
   if (awards.current?.player === player && progress.current) {
     const earned = [...ids].find(id => !awards.current?.ids.has(id));
     if (earned) motion?.emit('community-milestone', { id: earned, target: progress.current });
   }
   awards.current = { player, ids };
 }, [player, data, motion]);
 const isAdmin=role==='admin'||role==='superadmin';
 const {games,error:catalogError}=useListedGames();
 const achievements=data?.achievements.filter(a=>a.scope==='network'||games.some(game=>game.game_key===a.game_key))??[];

 return <section ref={progress} className="social-page progress-page"><div className="eyebrow">NETWORK / PLAYER PROGRESSION</div><h1>PROVE <em>YOURSELF.</em></h1><p className="social-lead">Verified milestones across CRASHOUT. Game achievements stay attached to their own destination; no shared currencies, invented stats, or self-awarded progress.</p>
 {!session?<div className="empty-state">SIGN IN TO VIEW YOUR PLAYER PROGRESSION.</div>:<><div className="progress-stats">{[['NETWORK PLAYERS',data?.network_players??'—',Users],['FRIEND LINKS',data?.network_friendships??'—',Users],['YOUR AWARDS',data?achievements.filter(a=>a.awarded_at).length:'—',Trophy],['AVAILABLE',data?achievements.length:'—',Award]].map(([label,value,Icon]:any)=><article key={label}><Icon size={18}/><span>{label}</span><b>{value}</b></article>)}</div>{(error||catalogError)&&<div className="auth-error">{error||catalogError}</div>}{message&&<div className="auth-message">{message}</div>}<RoyaltyPreference userId={session.user.id}/><div className="progress-toolbar"><span>ACHIEVEMENT REGISTER</span><button className="social-muted" disabled={busy} onClick={load}><RefreshCw size={14}/> REFRESH</button></div>{!achievements.length?<div className="empty-state">NO ACHIEVEMENTS HAVE BEEN PUBLISHED YET. CHECK BACK WHEN DESTINATION SERVICES BEGIN SENDING VERIFIED ACTIVITY.</div>:<div className="achievement-grid">{achievements.map(a=>{const pct=Math.min(100,Math.round(a.progress_count/a.target_count*100));return <article className={'achievement-card '+(a.awarded_at?'earned':'')} key={a.id}><div className="achievement-top"><span>{a.scope==='network'?'NETWORK':games.find(x=>x.game_key===a.game_key)?.name||a.game_key?.toUpperCase()}</span>{a.awarded_at?<Award size={18}/>:<Lock size={16}/>}</div><h2>{a.name}</h2><p>{a.description||'A verified milestone.'}</p><div className="achievement-progress"><i style={{width:pct+'%'}}/></div><div className="achievement-foot"><span>{a.awarded_at?'UNLOCKED':pct+'% COMPLETE'}</span><b>{a.progress_count.toLocaleString()} / {a.target_count.toLocaleString()}</b></div></article>})}</div>}
 {isAdmin&&<section className="admin-section achievement-admin"><div className="settings-title"><Plus size={17}/><div><b>CREATE ACHIEVEMENT</b><span>ADMINISTRATOR ONLY · SERVER-VERIFIED AWARDS</span></div></div><form className="achievement-form" onSubmit={save}><label>SCOPE<select value={form.scope} onChange={e=>setForm(v=>({...v,scope:e.target.value,game:''}))}><option value="network">Network-wide</option><option value="game">Single game</option></select></label>{form.scope==='game'&&<label>DESTINATION<select required value={form.game} onChange={e=>setForm(v=>({...v,game:e.target.value}))}><option value="">Choose game</option>{games.map(game=><option key={game.game_key} value={game.game_key}>{game.name}</option>)}</select></label>}<label>EVENT CODE<input required minLength={3} maxLength={48} pattern="[a-z0-9][a-z0-9_-]+" value={form.code} onChange={e=>setForm(v=>({...v,code:e.target.value.toLowerCase()}))} placeholder="first_win"/></label><label>DISPLAY NAME<input required maxLength={64} value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} placeholder="First Blood"/></label><label>DESCRIPTION<input maxLength={240} value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))} placeholder="What did the player accomplish?"/></label><label>CATEGORY<select value={form.category} onChange={e=>setForm(v=>({...v,category:e.target.value}))}><option value="milestone">Milestone</option><option value="skill">Skill</option><option value="social">Social</option><option value="seasonal">Seasonal</option></select></label><label>ICON KEY<input value={form.icon} maxLength={24} pattern="[a-z0-9_-]+" onChange={e=>setForm(v=>({...v,icon:e.target.value}))}/></label><label>REQUIRED EVENTS<input type="number" min="1" max="1000000000" required value={form.target} onChange={e=>setForm(v=>({...v,target:e.target.value}))}/></label><label className="achievement-publish"><input type="checkbox" checked={form.active} onChange={e=>setForm(v=>({...v,active:e.target.checked}))}/> PUBLISH IMMEDIATELY</label><button className="primary" disabled={busy}>SAVE ACHIEVEMENT</button></form></section>}
 <div className="progress-footnote"><Lock size={14}/> Activity ingestion is restricted to trusted service-role credentials. The browser cannot create events, edit progress, or grant awards.</div></>}
 </section>
}

function RoyaltyPreference({ userId }: { userId: string }) {
  const [choice, setChoice] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { refreshFeed } = useHangout();
  useEffect(() => {
    let current = true;
    void supabase?.from('network_royalty_preferences').select('show_progress')
      .eq('user_id', userId).maybeSingle().then(({ data, error }) => {
        if (!current) return;
        if (error) setError(requestError(error));
        else setChoice(data?.show_progress ?? false);
      });
    return () => { current = false; };
  }, [userId]);

  async function update(next: boolean) {
    if (!supabase || busy) return;
    setBusy(true);
    setError('');
    try {
      const { error } = await supabase.from('network_royalty_preferences').upsert({ user_id: userId, show_progress: next });
      if (error) throw error;
      setChoice(next);
      refreshFeed();
    } catch (cause) { setError(requestError(cause)); } finally { setBusy(false); }
  }

  return <section className="hangout-panel-section">
    <label><input type="checkbox" checked={choice ?? false} disabled={busy || choice === undefined}
      onChange={event => void update(event.target.checked)} /> Feature my verified game progress in CrashØut Royalty</label>
    {error && <p role="alert">{error}</p>}
  </section>;
}
