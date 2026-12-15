import { LifeAtmosphere } from './motion/Life';
import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Award, Check, LockKeyhole, Trophy } from 'lucide-react';
import { economyRequest, format, title, type EconomyState, type Mission } from './NetworkEconomy';
import { useDestinationCatalog } from './useListedGames';
import { requestError } from './hangout';
import { useObjectiveActions } from './Objectives';
import { RepEmblem } from './RepExperience';
import { routes } from './navigation';
import { experienceArt } from './experienceArt';

type Achievement = {
  id: string; scope: 'network' | 'game'; game_key: string | null; name: string; description: string;
  category: string; icon_key: string; target_count: number; progress_count: number; awarded_at: string | null;
};
type Accomplishment = {
  id: string; name: string; description: string; category: string; game?: string | null;
  target: number; progress: number; earned: boolean; date?: string | null; objective?: Mission;
};

export default function LegacyExperience({ state, userId, onSignIn }: {
  state: EconomyState; userId?: string; onSignIn: () => void;
}) {
  const [result, setResult] = useState<{ member: string; list?: Achievement[]; error?: string }>();
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => setRevision(value => value + 1), []);
  const [filter, setFilter] = useState('all');
  const [scope, setScope] = useState('all');
  const { games } = useDestinationCatalog();
  const { act, busy, notice, error } = useObjectiveActions(state);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const read = () => void economyRequest<{ achievements: Achievement[] }>('get_network_progress')
      .then(data => { if (active) setResult({ member: userId, list: data.achievements }); })
      .catch(cause => { if (active) setResult({ member: userId, error: requestError(cause) }); });
    read();
    window.addEventListener('focus', read);
    return () => { active = false; window.removeEventListener('focus', read); };
  }, [userId, revision]);
  const stored = result?.member === userId ? result : undefined;
  const verified = (stored?.list ?? []).map<Accomplishment>(award => ({
    id: award.id, name: award.name, description: award.description, category: award.category, game: award.game_key,
    target: award.target_count, progress: award.progress_count, earned: !!award.awarded_at, date: award.awarded_at,
  }));
  const permanent = (state.data?.missions ?? []).filter(mission => mission.category === 'street').map<Accomplishment>(mission => ({
    id: mission.id ?? mission.name, name: mission.name, description: mission.description, category: 'Milestone', game: mission.game,
    target: mission.target, progress: mission.count, earned: mission.status === 'completed' || mission.status === 'claimed', objective: mission,
  }));
  const collection = [...verified, ...permanent];
  const earned = collection.filter(award => award.earned);
  const filtered = collection.filter(award => (filter === 'all' || (filter === 'earned') === award.earned) &&
    (scope === 'all' || (award.game ?? 'network') === scope))
    .sort((a, b) => Number(b.earned) - Number(a.earned) || (b.date ?? '').localeCompare(a.date ?? ''));
  const name = (key: string) => games.find(game => game.slug === key || game.game_key === key)?.name ?? title(key);

  return <section className="experience legacy-page">
    <header className="experience-hero legacy-hero"><LifeAtmosphere />
      <img src={experienceArt.legacy} className="experience-hero-art" alt="" />
      <div className="experience-hero-copy"><h1>{state.names.street}</h1>
        {userId && <p>{earned.length} of {collection.length} accomplishments unlocked</p>}
        {earned.length > 0 && <a href={routes.account + '/customize'} className="experience-button">Customize profile <ArrowUpRight size={15} /></a>}
      </div>
    </header>
    {!userId ? <div className="experience-empty"><button type="button" onClick={onSignIn} className="experience-button">Sign in to view Legacy</button></div> : <>
      <div className="legacy-controls">
        <div className="exchange-switch" aria-label="Achievement status">
          {[['all', 'All'], ['earned', 'Unlocked'], ['locked', 'Locked']].map(([key, label]) =>
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
        </div>
        <label>Game<select value={scope} onChange={event => setScope(event.target.value)}>
          <option value="all">All games</option>
          {[...new Set(collection.map(award => award.game ?? 'network'))].map(key =>
            <option key={key} value={key}>{key === 'network' ? 'NetwØrk' : name(key)}</option>)}
        </select></label>
      </div>
      {(error || stored?.error || state.error) && <p role="alert" className="experience-error">{error ?? stored?.error ?? state.error} <button type="button" onClick={() => { retry(); state.reload(); }}>Retry</button></p>}
      {notice && <p role="status" className="experience-notice life-feedback"><Check size={18} /> {notice}</p>}
      <div className="legacy-grid">{filtered.map(award => <article key={award.id} className="legacy-medal" data-earned={award.earned}>
        <div className="legacy-art">{award.earned ? <RepEmblem level={award.target} /> : <Award aria-hidden="true" size={40} />}
          <small>{award.game ? name(award.game) : 'NetwØrk'}</small>
        </div>
        <div className="legacy-copy"><h2>{award.name}</h2>{award.description && <p>{award.description}</p>}
          <div className="legacy-meter"><progress aria-label={'Progress for ' + award.name} value={award.progress} max={award.target} /><span>{format(award.progress)} / {format(award.target)}</span></div>
          <div className="legacy-status">{award.earned ? <Trophy size={16} /> : <LockKeyhole size={15} />}
            {award.earned ? 'Unlocked' : 'Locked'} · {title(award.category)}
            {award.date && <time dateTime={award.date}>{new Date(award.date).toLocaleDateString()}</time>}
          </div>
          {award.objective?.status === 'completed' && <button className="experience-button primary-action" type="button" disabled={!!busy}
            onClick={() => { if (award.objective) void act(award.objective, 'claim'); }}>Claim reward</button>}
        </div>
      </article>)}</div>
      {filtered.length === 0 && <p className="experience-empty">{!stored && !state.data ? 'Loading accomplishments…' : 'There are no accomplishments in this view yet.'}</p>}
    </>}
  </section>;
}
