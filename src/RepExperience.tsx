import { LifeAtmosphere } from './motion/Life';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, LockKeyhole, X } from 'lucide-react';
import { economyRequest, format, styleColor, type Economy, type EconomyState, type Milestone, type RepCatalog } from './NetworkEconomy';
import { routes } from './navigation';

export function RepEmblem({ level, className }: { level: number; className?: string }) {
  const rings = Math.min(5, Math.max(1, 1 + Math.floor((level - 1) / 10)));
  const teeth = Math.min(12, 5 + rings);
  return <svg viewBox="0 0 160 160" aria-hidden="true" className={className} fill="none">
    <circle cx="80" cy="80" r="72" stroke="currentColor" strokeOpacity=".24" strokeWidth="1" strokeDasharray="2 5" />
    <circle cx="80" cy="80" r="59" stroke="currentColor" strokeOpacity=".43" />
    {Array.from({ length: teeth }, (_, index) =>
      <path key={index} d="M80 15v11m-3-11h6" transform={`rotate(${index * 360 / teeth} 80 80)`} stroke="currentColor" strokeWidth="2" />)}
    {Array.from({ length: rings }, (_, index) =>
      <circle key={index} cx="80" cy="80" r={49 - index * 6} stroke="currentColor" strokeOpacity={.22 + index * .07} />)}
    <path d="M61 46h39l17 17v34l-17 17H61L44 97V63zm6 14-9 9v22l9 9h26l10-10V69l-9-9z" fill="currentColor" fillRule="evenodd"/>
    <path d="M50 111l58-61 8 8-58 61z" fill="currentColor" />
    <path d="M5 80h13m124 0h13M80 5v9m0 132v9" stroke="currentColor" strokeWidth="2" />
  </svg>;
}

type Props = { state: EconomyState; signedIn: boolean; onSignIn: () => void };

const unlocked = (item: Milestone) => item.status === 'unlocked' || item.status === 'equipped';
const milestoneLabel = (item: Milestone) => item.status === 'equipped' ? 'Equipped' : unlocked(item) ? 'Earned'
  : item.status === 'available' ? 'Unlocking' : item.status === 'locked' ? 'Locked' : 'Level reward';

export default function RepExperience({ state, signedIn, onSignIn }: Props) {
  const { data, names } = state;
  const [catalog, setCatalog] = useState<RepCatalog>();
  const [catalogError, setCatalogError] = useState(false);
  const [selected, setSelected] = useState<Milestone>();
  const [view, setView] = useState<'all' | 'earned'>('all');
  const dialog = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLOListElement>(null);
  const rep = data?.enabled ? data.rep : undefined;
  useEffect(() => {
    if (!signedIn || !data?.enabled) return;
    let current = true;
    void economyRequest<Economy>('network_economy_config_v1').then(result => {
      if (current) {
        setCatalog(result?.rep_catalog);
        setCatalogError(!result?.rep_catalog);
      }
    }).catch(() => { if (current) setCatalogError(true); });
    return () => { current = false; };
  }, [signedIn, data?.enabled]);
  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal();
  }, [selected]);

  const publicCatalog = data?.enabled ? data.rep_catalog ?? catalog : undefined;
  const preview = new Map(publicCatalog?.milestones.map(reward => [reward.id, reward]));
  const milestones = (data?.milestones ?? publicCatalog?.milestones ?? []).map(item => ({
    ...item, preview: preview.get(item.id)?.preview ?? item.preview,
  }));
  const next = milestones.find(item => !unlocked(item) && (!rep || item.level > rep.level));
  const visible = view === 'earned' ? milestones.filter(unlocked) : milestones;
  const progress = rep?.next == null ? 100 : (rep.xp - rep.floor) / Math.max(1, rep.next - rep.floor) * 100;
  const activeTier = publicCatalog?.ranks.find(tier => rep && rep.level >= tier.from && rep.level <= tier.to);
  function scroll(direction: number) {
    track.current?.scrollBy({
      left: direction * 354, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  return <section className="experience rep-experience">
    <header className="experience-hero rep-hero"><LifeAtmosphere />
      <div className="rep-hero-identity">
        <h1>{names.rep}</h1>
        {rep ? <><p className="rep-rank-name">{rep.rank.name}</p><span className="rep-lifetime">{format(rep.xp)} lifetime {names.xp}</span></>
          : !signedIn ? <button type="button" className="experience-button" onClick={onSignIn}>Sign in to view REP</button>
            : <p role={state.error ? 'alert' : 'status'}>{state.error ?? (data ? 'REP is currently unavailable.' : 'Loading REP…')}</p>}
      </div>
      <figure className="rep-emblem" style={styleColor(rep?.rank.color ?? '#c7dba8')}>
        <RepEmblem level={activeTier?.from ?? rep?.level ?? 1} />
        {rep && <figcaption>LEVEL <b>{rep.level}</b></figcaption>}
      </figure>
      {rep && <div className="rep-hero-meter">
        <div><span>{rep.next == null ? 'Max level' : 'Level ' + rep.level + ' → ' + (rep.level + 1)}</span><strong>
          {rep.next == null ? 'Level cap reached' : format(Math.max(0, rep.next - rep.xp)) + ' ' + names.xp + ' to go'}
        </strong></div>
        <div className="rep-progress" role="progressbar" aria-label="XP to next level" aria-valuenow={Math.round(Math.min(100, Math.max(0, progress)))} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: Math.max(0, Math.min(100, progress)) + '%' }} />
        </div>
      </div>}
    </header>
    {next && <button className="rep-next" type="button" onClick={() => setSelected(next)}>
      <span><small>{rep ? 'Next unlock' : 'First milestone'} · Level {next.level}</small><strong>{next.name}</strong></span>
      <span className="rep-next-arrow">Preview <ArrowUpRight size={16} /></span>
    </button>}
    <section className="experience-section" aria-labelledby="reward-track-heading">
      <div className="experience-section-title"><h2 id="reward-track-heading">Reward track</h2>
        <div className="track-controls">
          <button type="button" className="experience-button icon-action" aria-label="Scroll milestones left" disabled={!visible.length} onClick={() => scroll(-1)}><ArrowLeft size={19} /></button>
          <button type="button" className="experience-button icon-action" aria-label="Scroll milestones right" disabled={!visible.length} onClick={() => scroll(1)}><ArrowRight size={19} /></button>
        </div>
      </div>
      {signedIn && <div className="exchange-switch"><button type="button" aria-pressed={view === 'all'} onClick={() => setView('all')}>All milestones</button>
        <button type="button" aria-pressed={view === 'earned'} onClick={() => setView('earned')}>Earned</button></div>}
      {visible.length ? <ol className="rep-track" ref={track} aria-label="Milestone rewards" tabIndex={0}>
        {visible.map((item, index) => <li key={item.id} data-status={item.status} data-major={item.level % 10 === 0 && item.level > 0}>
          <button type="button" aria-current={item.id === next?.id ? 'step' : undefined} onClick={() => setSelected(item)} aria-label={'Preview ' + item.name}>
            <span className="track-level">Level {item.level}{item.level === visible[index - 1]?.level && <span className="sr-only"> reward</span>}</span>
            <div className="track-art">
              {item.preview && !item.placeholder ? <img src={item.preview} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <RepEmblem level={item.level} />}
            </div>
            <strong>{item.name}</strong>
            <small>{unlocked(item) ? <Check size={15} /> : item.status === 'locked' ? <LockKeyhole size={14} /> : null} {milestoneLabel(item)}</small>
          </button>
        </li>)}
      </ol> : <p className="experience-empty">{view === 'earned' ? 'No rewards earned yet.' : data ? 'No milestones to display.' : 'Loading milestones…'}</p>}
    </section>
    <section className="experience-section" aria-labelledby="rep-rank-heading">
      <h2 id="rep-rank-heading">{names.ranks}</h2>
      {publicCatalog?.ranks.length ? <ol className="rep-tiers rep-rank-band">{publicCatalog.ranks.map(tier =>
        <li key={tier.from} aria-current={activeTier?.from === tier.from ? 'true' : undefined} style={styleColor(tier.color)}>
          <RepEmblem level={tier.from} /><strong>{tier.name}</strong>
          <small>{tier.from === tier.to ? 'Level ' + tier.from : 'Levels ' + tier.from + '–' + tier.to}</small>
        </li>)}</ol> : <p className="experience-empty">{catalogError || data ? 'Rank details are unavailable.' : 'Loading ranks…'}</p>}
    </section>
    <dialog ref={dialog} className="experience-dialog milestone-dialog" aria-labelledby="milestone-title" onClose={() => setSelected(undefined)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      {selected && <div className="milestone-content">
        <button className="experience-close" type="button" aria-label="Close reward preview" onClick={() => dialog.current?.close()}><X size={22} /></button>
        <div className="milestone-art">{selected.preview && !selected.placeholder ? <img src={selected.preview} alt={selected.name} referrerPolicy="no-referrer" /> : <RepEmblem level={selected.level} />}</div>
        <p>Level {selected.level} · {milestoneLabel(selected)}</p><h2 id="milestone-title">{selected.name}</h2>
        {unlocked(selected) && <a className="experience-button" href={routes.stash}>View in Vault <ArrowUpRight size={16} /></a>}
      </div>}
    </dialog>
  </section>;
}

export function RepFeedback({ state, member }: { state: EconomyState; member?: string }) {
  const snapshot = useRef<{ member: string; level: number; earned: number }>();
  const [text, setText] = useState('');
  const rep = state.data?.rep;
  const earned = state.data?.milestones?.filter(unlocked).length ?? 0;
  useEffect(() => {
    if (!member || !rep) return;
    const before = snapshot.current;
    snapshot.current = { member, level: rep.level, earned };
    if (before?.member !== member) {
      setText('');
      return;
    }
    if (rep.level > before.level || earned > before.earned) {
      const level = rep.level > before.level ? 'REP level ' + rep.level : 'Milestone unlocked';
      setText(earned > before.earned && rep.level > before.level ? level + ' · New milestone rewards' : level);
    }
  }, [member, rep, earned]);
  useEffect(() => {
    if (!text) return;
    const timeout = window.setTimeout(() => setText(''), 6000);
    return () => window.clearTimeout(timeout);
  }, [text]);
  return member && text ? <a className="rep-feedback" href={routes.rankings} onClick={() => setText('')} role="status">
    <RepEmblem level={rep?.level ?? 1} /> {text}
  </a> : null;
}
