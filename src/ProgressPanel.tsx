import { useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { supabase } from './lib';
import { requestError, useHangout } from './hangout';
import useListedGames from './useListedGames';

const blank={scope:'network',game:'',code:'',name:'',description:'',category:'milestone',icon:'trophy',target:'1',active:false};

export function AchievementAdmin() {
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[form,setForm]=useState(blank);
 const {games}=useListedGames();
 async function save(e:FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');setMessage('');try{const{error}=await supabase.rpc('admin_save_achievement',{p_id:null,p_scope:form.scope,p_game_key:form.scope==='game'?form.game:null,p_code:form.code.trim().toLowerCase(),p_name:form.name.trim(),p_description:form.description,p_category:form.category,p_icon_key:form.icon,p_target_count:Number(form.target),p_active:form.active});if(error)throw error;setMessage('Achievement definition saved. Awards can only come from trusted game-service events.');setForm(blank);}catch(e){setError(e instanceof Error?e.message:'Could not save achievement.')}finally{setBusy(false)}}

 return <><section className="admin-section achievement-admin"><div className="settings-title"><Plus size={17}/><div><b>CREATE ACHIEVEMENT</b><span>ADMINISTRATOR ONLY · SERVER-VERIFIED AWARDS</span></div></div><form className="achievement-form" onSubmit={save}><label>SCOPE<select value={form.scope} onChange={e=>setForm(v=>({...v,scope:e.target.value,game:''}))}><option value="network">Network-wide</option><option value="game">Single game</option></select></label>{form.scope==='game'&&<label>DESTINATION<select required value={form.game} onChange={e=>setForm(v=>({...v,game:e.target.value}))}><option value="">Choose game</option>{games.map(game=><option key={game.game_key} value={game.game_key}>{game.name}</option>)}</select></label>}<label>EVENT CODE<input required minLength={3} maxLength={48} pattern="[a-z0-9][a-z0-9_-]+" value={form.code} onChange={e=>setForm(v=>({...v,code:e.target.value.toLowerCase()}))} placeholder="first_win"/></label><label>DISPLAY NAME<input required maxLength={64} value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} placeholder="First Blood"/></label><label>DESCRIPTION<input maxLength={240} value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))} placeholder="What did the player accomplish?"/></label><label>CATEGORY<select value={form.category} onChange={e=>setForm(v=>({...v,category:e.target.value}))}><option value="milestone">Milestone</option><option value="skill">Skill</option><option value="social">Social</option><option value="seasonal">Seasonal</option></select></label><label>ICON KEY<input value={form.icon} maxLength={24} pattern="[a-z0-9_-]+" onChange={e=>setForm(v=>({...v,icon:e.target.value}))}/></label><label>REQUIRED EVENTS<input type="number" min="1" max="1000000000" required value={form.target} onChange={e=>setForm(v=>({...v,target:e.target.value}))}/></label><label className="achievement-publish"><input type="checkbox" checked={form.active} onChange={e=>setForm(v=>({...v,active:e.target.checked}))}/> PUBLISH IMMEDIATELY</label><button className="primary" disabled={busy}>SAVE ACHIEVEMENT</button></form></section>
 {error && <p className="auth-error" role="alert">{error}</p>}
 {message && <p className="auth-message" role="status">{message}</p>}</>;
}

export function RoyaltyPreference({ userId }: { userId: string }) {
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
