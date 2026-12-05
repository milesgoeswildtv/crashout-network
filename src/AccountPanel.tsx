import { useEffect, useState, type FormEvent } from 'react';
import { Copy, Save, ShieldCheck, UserRound, Upload, ImageOff, Gamepad2 } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { supabase, telegramAuthEnabled } from './lib';
import ProfileLoadout from './economy/ProfileLoadout';
import { availabilityLabels, readDestinations, type DestinationCard } from './NetworkHub';
type Profile={player_id:string;username:string;display_name:string;avatar_url:string|null};
export default function AccountPanel({session,profile,onProfileUpdated}:{session:Session|null;profile:Profile|null;onProfileUpdated:(p:Profile)=>void}) {
 const [username,setUsername]=useState(profile?.username||''),[displayName,setDisplayName]=useState(profile?.display_name||'');
 const [busy,setBusy]=useState(false),[avatarBusy,setAvatarBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[copied,setCopied]=useState(false),[gameLinks,setGameLinks]=useState<Array<{game_key:string;external_player_id:string}>>([]),[linksLoading,setLinksLoading]=useState(false),[destinationRegistry,setDestinationRegistry]=useState<DestinationCard[]>([]),[registryLoading,setRegistryLoading]=useState(true),[oauthGrants,setOauthGrants]=useState<Array<{client:{id:string;name:string;uri:string;logo_uri:string};scopes:string[];granted_at:string}>|null>(null),[grantBusy,setGrantBusy]=useState<string|null>(null);
 const identities=(session?.user.identities||[]).filter(identity=>['discord','custom:telegram'].includes(identity.provider));
 useEffect(() => {
  const client = supabase;
  const userId = session?.user.id;
  if (!client || !userId) return;
  let active = true;
  const load = async () => {
   setLinksLoading(true);
   setRegistryLoading(true);
   const [links, registry, grants] = await Promise.all([
    client.from('game_links').select('game_key,external_player_id').eq('user_id', userId),
    readDestinations(),
    client.auth.oauth.listGrants().catch(() => null),
   ]);
   if (!active) return;
   setGameLinks(links.data ?? []);
   setDestinationRegistry((registry?.data ?? []) as DestinationCard[]);
   setOauthGrants(!grants || grants.error ? null : grants.data);
   setLinksLoading(false);
   setRegistryLoading(false);
   if (links.error || registry?.error) setError('Some destination details could not be loaded.');
  };
  const onFocus = () => { void load(); };
  window.addEventListener('focus', onFocus);
  void load();
  return () => { active = false; window.removeEventListener('focus', onFocus); };
 }, [session?.user.id]);
 async function connectDiscord(){if(!supabase)return;setError('');const{error}=await supabase.auth.linkIdentity({provider:'discord',options:{redirectTo:window.location.origin}});if(error)setError(error.message)}
 async function connectTelegram(){if(!supabase)return;setError('');const{error}=await supabase.auth.linkIdentity({provider:'custom:telegram',options:{redirectTo:window.location.origin}});if(error)setError(error.message)}
 async function revokeOAuthGrant(clientId:string){if(!supabase||grantBusy)return;setGrantBusy(clientId);setError('');setMessage('');try{const{error}=await supabase.auth.oauth.revokeGrant({clientId});if(error)throw error;setOauthGrants(current=>current?.filter(grant=>grant.client.id!==clientId)??[]);setMessage('Application access revoked.')}catch(e){setError(e instanceof Error?e.message:'Could not revoke application access.')}finally{setGrantBusy(null)}}
 async function save(e:FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');setMessage('');try{const{data,error}=await supabase.rpc('update_player_identity',{new_username:username.trim(),new_display_name:displayName.trim()});if(error)throw error;const row=Array.isArray(data)?data[0]:data;if(!row)throw new Error('The profile update returned no player record.');onProfileUpdated({player_id:row.player_id,username:row.username,display_name:row.display_name,avatar_url:profile?.avatar_url||null});setUsername(row.username);setDisplayName(row.display_name);setMessage('Player identity saved.')}catch(e){setError(e instanceof Error?e.message:'Could not save your identity.')}finally{setBusy(false)}}
 async function uploadAvatar(file?:File){if(!supabase||!session||!profile||!file)return;setError('');setMessage('');if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setError('Choose a JPG, PNG, or WebP image.');return}if(file.size>2097152){setError('Avatar images must be 2 MB or smaller.');return}setAvatarBusy(true);try{const ext=file.type==='image/jpeg'?'jpg':file.type==='image/png'?'png':'webp';const path=session.user.id+'/avatar.'+ext;const{error:uploadError}=await supabase.storage.from('player-avatars').upload(path,file,{upsert:true,contentType:file.type,cacheControl:'3600'});if(uploadError)throw uploadError;const{data}=supabase.storage.from('player-avatars').getPublicUrl(path);const{error:updateError}=await supabase.from('profiles').update({avatar_url:data.publicUrl}).eq('id',session.user.id);if(updateError)throw updateError;onProfileUpdated({...profile,avatar_url:data.publicUrl+'?v='+Date.now()});setMessage('Profile image updated.')}catch(e){setError(e instanceof Error?e.message:'Could not upload your avatar.')}finally{setAvatarBusy(false)}}
 async function removeAvatar(){if(!supabase||!session||!profile?.avatar_url)return;setAvatarBusy(true);setError('');setMessage('');try{const marker='/storage/v1/object/public/player-avatars/',i=profile.avatar_url.indexOf(marker);if(i<0)throw new Error('The saved avatar path is invalid.');const path=decodeURIComponent(profile.avatar_url.slice(i+marker.length).split('?')[0]);const{error:removeError}=await supabase.storage.from('player-avatars').remove([path]);if(removeError)throw removeError;const{error:updateError}=await supabase.from('profiles').update({avatar_url:null}).eq('id',session.user.id);if(updateError)throw updateError;onProfileUpdated({...profile,avatar_url:null});setMessage('Profile image removed.')}catch(e){setError(e instanceof Error?e.message:'Could not remove your avatar.')}finally{setAvatarBusy(false)}}
 async function copyId(){if(!profile)return;try{await navigator.clipboard.writeText(profile.player_id);setCopied(true);window.setTimeout(()=>setCopied(false),1600)}catch{setError('Clipboard access is unavailable in this browser.')}}
 if(!session)return <section className="social-page"><div className="eyebrow">NETWORK / ACCOUNT</div><h1>PLAYER <em>ACCESS.</em></h1><div className="empty-state">SIGN IN TO MANAGE YOUR ACCOUNT.</div></section>;
 return <section className="social-page account-page"><div className="eyebrow">NETWORK / ACCOUNT SETTINGS</div><h1>YOUR <em>IDENTITY.</em></h1><p className="social-lead">Manage your public player identity and account security. Your Player ID cannot be changed.</p>
 {error&&<div className="auth-error">{error}</div>}{message&&<div className="auth-message">{message}</div>}
 <div className="settings-card"><div className="settings-title"><ShieldCheck size={17}/><div><b>LOGIN METHODS</b><span>Ways to access this same Crashout identity.</span></div></div><div className="connection-list">{identities.map(identity=><div className="connection-row" key={identity.id}><span><b>{identity.provider==='custom:telegram'?'TELEGRAM':identity.provider.toUpperCase()}</b><small>{identity.identity_data?.user_name||identity.identity_data?.email||'Verified identity'}</small></span><strong className="connection-status">CONNECTED</strong></div>)}{!identities.some(identity=>identity.provider==='discord')&&<div className="connection-row"><span><b>DISCORD</b><small>Connect Discord to this Crashout account.</small></span><button className="social-action" onClick={connectDiscord}>CONNECT</button></div>}{!identities.some(identity=>identity.provider==='custom:telegram')&&<div className="connection-row"><span><b>TELEGRAM</b><small>Connect Telegram to this Crashout account.</small></span>{telegramAuthEnabled?<button className="social-action" onClick={connectTelegram}>CONNECT</button>:<strong className="connection-pending">UNAVAILABLE</strong>}</div>}</div></div><div className="settings-card"><div className="settings-title"><ShieldCheck size={17}/><div><b>AUTHORIZED APPLICATIONS</b><span>Services allowed to sign in with your CRASHOUT identity.</span></div></div>{oauthGrants===null?<p className="settings-note">Authorized application management will appear here when CRASHOUT OAuth is enabled.</p>:oauthGrants.length===0?<p className="settings-note">No third-party applications currently have authorization.</p>:<div className="connection-list">{oauthGrants.map(grant=><div className="connection-row" key={grant.client.id}><span><b>{grant.client.name}</b><small>{grant.scopes.join(' · ')||'Identity access'} · Authorized {new Date(grant.granted_at).toLocaleDateString()}</small></span><button className="social-action" disabled={grantBusy!==null} onClick={()=>void revokeOAuthGrant(grant.client.id)}>{grantBusy===grant.client.id?'REVOKING...':'REVOKE ACCESS'}</button></div>)}</div>}</div><div className="settings-card">
   <div className="settings-title"><Gamepad2/><div><b>DESTINATIONS</b><span>Sign in with the Network from a game site.</span></div></div>
   {linksLoading || registryLoading ? <p role="status">Loading destinations…</p> : <div className="connection-list">{destinationRegistry.map(game=>{
    const link = gameLinks.find(item => item.game_key === game.game_key);
    const availability = game.availability === 'coming_soon' ? 'In development' : availabilityLabels[game.availability];
    const state = link ? 'Connected' : game.launch_url
      ? game.website_network_sign_in ? 'Network sign-in' : 'Network sign-in pending'
      : availability;
    return <div className="connection-row" key={game.slug}>
     <span><b>{game.name}</b><small>{state}</small></span>
     {game.launch_url && <a className="social-action" href={game.launch_url}>Open {game.name}</a>}
    </div>;
   })}</div>}
  </div><div className="account-id-card"><div className="player-avatar">{profile?.avatar_url?<img src={profile.avatar_url} alt="Your player avatar"/>:<UserRound/>}</div><div><span>PERMANENT PLAYER ID</span><b>{profile?.player_id||'PROVISIONING'}</b></div><button className="social-muted" onClick={copyId} disabled={!profile}><Copy size={14}/>{copied?'COPIED':'COPY'}</button></div>
 <div className="settings-card avatar-settings"><div className="settings-title"><Upload size={17}/><div><b>PLAYER AVATAR</b><span>JPG, PNG, or WebP · 2 MB maximum · visible on public player cards.</span></div></div><label className="avatar-upload">CHOOSE IMAGE<input type="file" accept="image/jpeg,image/png,image/webp" disabled={avatarBusy||!profile} onChange={e=>{void uploadAvatar(e.target.files?.[0]);e.currentTarget.value=''}}/></label>{profile?.avatar_url&&<button className="social-action avatar-remove" disabled={avatarBusy} onClick={removeAvatar}><ImageOff size={15}/>REMOVE AVATAR</button>}</div>
 <ProfileLoadout key={session.user.id} name={profile?.display_name} avatar={profile?.avatar_url} />
 <form className="settings-card" onSubmit={save}><div className="settings-title"><UserRound size={17}/><div><b>PUBLIC IDENTITY</b><span>What other players see across the network.</span></div></div><label>DISPLAY NAME<input value={displayName} onChange={e=>setDisplayName(e.target.value)} minLength={1} maxLength={32} required autoComplete="nickname"/></label><label>USERNAME<input value={username} onChange={e=>setUsername(e.target.value)} minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" required autoComplete="username"/><small>3–20 letters, numbers, or underscores. Must be unique.</small></label><button className="primary" disabled={busy||!profile}><Save size={15}/>{busy?'SAVING...':'SAVE IDENTITY'}</button></form>
 </section>;
}
