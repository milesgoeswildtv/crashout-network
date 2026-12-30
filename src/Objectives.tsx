import { LifeAtmosphere } from './motion/Life';
import { useBrandCopy } from './brandLanguage';
import { useEffect, useRef, useState, type ReactNode, type KeyboardEvent } from 'react';
import { ArrowUpRight, Check, Clock3, Gamepad2, LockKeyhole, RotateCcw, SlidersHorizontal, Target, Zap } from 'lucide-react';
import { format, economyRequest, styleColor, title, type EconomyState, type Mission } from './NetworkEconomy';
import { gameCopy, gameLabel, gameRouteKey, useDestinationCatalog } from './useListedGames';
import { requestError } from './hangout';
import { routes } from './navigation';
import { experienceArt } from './experienceArt';
import { DestinationPoster } from './DestinationPoster';

export function Countdown({ expiry, serverNow }: { expiry: string; serverNow?: string }) {
  const due = Date.parse(expiry);
  const [now, setNow] = useState(Date.now);
  const offset = useRef(0);
  useEffect(() => {
    offset.current = serverNow ? Date.parse(serverNow) - Date.now() : 0;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [serverNow]);
  const minutes = Math.max(0, Math.floor((due - now - offset.current) / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const label = days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes % 60}m` : minutes ? `${minutes}m` : '<1m';
  return <time data-ending-soon={minutes < 60 || undefined} dateTime={expiry} title={new Date(expiry).toLocaleString()}>{label}</time>;
}

const historyStatuses = ['claimed', 'expired', 'replaced'];
const objectiveCategories = [['daily', 'Daily'], ['weekly', 'Weekly'], ['seasonal', 'Seasonal'], ['event', 'Events']];

type ObjectiveProps = { state: EconomyState; signedIn: boolean; onSignIn: () => void };

export function ObjectiveActivity({ state, fallback }: { state: EconomyState; fallback?: ReactNode }) {
  const { games } = useDestinationCatalog();
  const { data } = state;
  const missions = data?.enabled ? data.missions?.filter(mission => mission.category !== 'street' && !historyStatuses.includes(mission.status)) ?? [] : [];
  const next = missions.find(mission => mission.status === 'completed') ?? missions.find(mission => mission.status !== 'locked' && mission.status !== 'reserve');
  return next ? <aside className="objective-activity" aria-label="Current objectives">
    <Target size={20} aria-hidden="true" />
    <span><strong>{gameCopy(next.name, games)}</strong><small>{next.status === 'completed' ? 'Reward ready to claim' : `${next.count} / ${next.target} complete`}</small></span>
    <a href={routes.missions}>Objectives <ArrowUpRight size={15} /></a>
  </aside> : fallback;
}

export default function Objectives({ state, signedIn, onSignIn }: ObjectiveProps) {
  const missions = (state.data?.missions ?? []).filter(row => objectiveCategories.some(([id]) => id === row.category));
  const categories = objectiveCategories.filter(([id]) => missions.some(item => item.category === id) || (id === 'daily' && state.data?.mission_queue));
  const [category, setCategory] = useState('daily');
  const active = categories.some(([id]) => id === category) ? category : categories[0]?.[0];
  const [filters, setFilters] = useState(false);
  const [status, setStatus] = useState('all');
  const [game, setGame] = useState('all');
  const { data, names } = state;
  const { games } = useDestinationCatalog();
  const { notice, claimed, error, busy, act } = useObjectiveActions(state);
  const completion = useBrandCopy('objective');
  const inRotation = missions.filter(mission => mission.category === active);
  const dates = active === 'daily' ? data?.daily_reset : active === 'weekly' ? data?.weekly_reset : undefined;
  const boundary = Date.parse(dates ?? '');
  const duration = (active === 'weekly' ? 7 : 1) * 86_400_000;
  const current = inRotation.filter(mission => !['expired', 'replaced'].includes(mission.status) &&
    (!dates || mission.expires_at && Date.parse(mission.expires_at) > boundary - duration && Date.parse(mission.expires_at) <= boundary));
  const queued = active === 'daily' && !!data?.mission_queue;
  const activeCount = current.filter(mission => mission.queue_slot && mission.queue_slot <= 3).length;
  const reserveCount = current.filter(mission => mission.status === 'reserve').length;
  const completed = current.filter(mission => ['completed', 'claimed'].includes(mission.status)).length;
  const unclaimed = missions.filter(mission => mission.status === 'completed').length;

  function selectCategory(next: string) {
    setCategory(next);
    setGame('all');
    setStatus('all');
  }

  function tabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const indices: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: categories.length - 1 };
    if (!(event.key in indices)) return;
    event.preventDefault();
    const next = categories[(indices[event.key] + categories.length) % categories.length][0];
    selectCategory(next);
    document.getElementById('objective-tab-' + next)?.focus();
  }

  const selected = inRotation.filter(mission => (game === 'all' || (mission.game ?? 'network') === game) &&
    (status === 'all' || mission.status === status));
  const primary = selected.filter(mission => mission.status !== 'reserve' && (status !== 'all' || !historyStatuses.includes(mission.status)))
    .sort((a, b) => Number(b.status === 'completed') - Number(a.status === 'completed'));
  const reserve = selected.filter(mission => mission.status === 'reserve');
  const archive = status === 'all' ? selected.filter(mission => historyStatuses.includes(mission.status)) : [];
  const card = (mission: Mission) => <ObjectiveCard key={mission.id ?? mission.name} state={state} mission={mission}
    game={games.find(row => row.slug === mission.game)} disabled={!!busy} act={act} />;

  return <section className="experience objectives-page">
    <header className="experience-hero objectives-hero"><LifeAtmosphere />
      <img className="experience-hero-art" src={experienceArt.community} alt="" />
      <div className="experience-hero-copy"><h1>{names.missions}</h1>
        {signedIn && categories.length > 0 && <div className="objective-summary">
          {queued ? <>
            <span><b>{activeCount}/3</b> active</span><span><b>{reserveCount}/3</b> reserve</span>
            {data?.mission_next_at && <span><Clock3 size={15} /> Next objective in <Countdown expiry={data.mission_next_at} serverNow={data.server_now} /></span>}
          </> : <span><b>{completed}/{current.length}</b> {active} complete</span>}
          {dates && <span><Clock3 size={15} /> {title(active)} reset in <Countdown expiry={dates} serverNow={data?.server_now} /></span>}
          {!!unclaimed && <span aria-label="Unclaimed rewards"><Check size={17} /> {unclaimed} to claim</span>}
        </div>}
      </div>
    </header>
    {!signedIn ? <div className="experience-empty"><button type="button" className="experience-button" onClick={onSignIn}>Sign in to view objectives</button></div>
      : state.error ? <div className="experience-empty" role="alert">{state.error} <button type="button" onClick={state.reload}>Retry</button></div>
      : !data ? <p className="experience-loading" role="status">Loading objectives…</p>
      : !data.enabled || categories.length === 0 ? <p className="experience-empty">There are no active objectives right now.</p>
      : <>
        <div className="objective-navigation">
          <div className="experience-tabs" role="tablist" aria-label="Objective categories">
            {categories.map(([id, label], index) => <button key={id} type="button" role="tab" id={'objective-tab-' + id}
              aria-selected={active === id} aria-controls="objective-results" tabIndex={active === id ? 0 : -1}
              onClick={() => selectCategory(id)} onKeyDown={event => tabKey(event, index)}>{id === 'daily' && data.mission_queue ? 'Standard' : label}</button>)}
          </div>
          <button type="button" className="experience-button" aria-expanded={filters} aria-controls="objective-filters"
            onClick={() => setFilters(value => !value)}><SlidersHorizontal size={16} /> Filters{(game !== 'all' || status !== 'all') && ' · Active'}</button>
        </div>
        <div className="experience-filters" id="objective-filters" hidden={!filters}>
          <label>Game<select value={game} onChange={event => setGame(event.target.value)}>
            <option value="all">All games</option>
            {[...new Set(inRotation.map(mission => mission.game ?? 'network'))].map(slug =>
              <option key={slug} value={slug}>{gameLabel(games, slug)}</option>)}
          </select></label>
          <label>Status<select value={status} onChange={event => setStatus(event.target.value)}><option value="all">All statuses</option>
            {['available', 'in progress', 'completed', 'claimed', 'expired', 'replaced', 'locked', 'reserve'].map(item => <option key={item} value={item}>{title(item)}</option>)}
          </select></label>
        </div>
        {notice && <div className="experience-notice life-feedback" role="status"><Check size={20} /> <span>{notice}{claimed && <small className="life-quip">{completion}</small>}</span></div>}
        {error && <p className="experience-error" role="alert">{error}</p>}
        <div role="tabpanel" id="objective-results" aria-labelledby={'objective-tab-' + active}>
          <div className="objective-grid">{primary.map(card)}</div>
          {!primary.length && <p className="experience-empty">{archive.length ? 'You’re caught up.' : 'No objectives match this view.'}</p>}
          {reserve.length > 0 && <details className="experience-details"><summary>Reserve objectives ({reserve.length})</summary>
            <div className="objective-grid">{reserve.map(card)}</div></details>}
          {archive.length > 0 && <details className="experience-details"><summary>Objective history ({archive.length})</summary>
            <div className="objective-grid">{archive.map(card)}</div></details>}
        </div>
      </>}
  </section>;
}

export function useObjectiveActions(state: EconomyState) {
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [claimed, setClaimed] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  async function act(mission: Mission, operation: 'claim' | 'reroll') {
    if (!mission.id || pending.current) return;
    if (operation === 'reroll' && !window.confirm('Use today’s free reroll to replace this objective?')) return;
    pending.current = true;
    setBusy(mission.id);
    setNotice('');
    setError('');
    try {
      const reward = await economyRequest<{ coin?: number; xp?: number }>('network_' + operation + '_v1', { p_id: mission.id });
      const earned = [
        reward?.coin ? '+' + format(reward.coin) + ' ' + state.names.coin : '',
        reward?.xp ? '+' + format(reward.xp) + ' ' + state.names.xp : '',
      ].filter(Boolean).join(' · ');
      setClaimed(operation === 'claim');
      setNotice(operation === 'claim' ? 'Rewards claimed' + (earned ? ' · ' + earned : '.') : 'Daily objective replaced.');
      state.reload();
    } catch (cause) {
      setError(requestError(cause));
    } finally {
      pending.current = false;
      setBusy('');
    }
  }
  return { busy, notice, claimed, error, act };
}

export function ObjectiveCard({ state, mission, game, disabled, act }: {
  state: EconomyState; mission: Mission; game?: ReturnType<typeof useDestinationCatalog>['games'][number]; disabled: boolean;
  act: (mission: Mission, operation: 'claim' | 'reroll') => Promise<void>;
}) {
  const { games } = useDestinationCatalog();
  const { names, data } = state;
  const ready = mission.status === 'completed';
  const active = ['available', 'in progress'].includes(mission.status);
  const reroll = mission.category === 'daily' && active && !!data?.reroll;
  return <article className="objective-card" data-status={mission.status}>
    <div className="objective-card-scene">
      {game ? <DestinationPoster destination={game} /> : <img src={experienceArt.study} alt="" loading="lazy" />}
      <span className="objective-source">{mission.game ? <Gamepad2 size={15} /> : <Target size={15} />}
        {gameLabel(games, mission.game)}</span>
      <span className="objective-state">{ready ? <Check size={15} /> : mission.status === 'locked' ? <LockKeyhole size={14} /> : null}
        {ready ? 'Ready to claim' : title(mission.status)}</span>
    </div>
    <div className="objective-card-body">
      <h2>{gameCopy(mission.name, games)}</h2>
      <p>{gameCopy(mission.description, games)}</p>
      <div className="objective-meter"><progress aria-label={'Progress for ' + mission.name} value={mission.count} max={mission.target} />
        <b>{mission.count}/{mission.target}</b></div>
      <div className="objective-rewards">
        {mission.coin > 0 && <span><b aria-hidden="true">{names.symbol}</b> {format(mission.coin)} {names.coin}</span>}
        {mission.xp > 0 && <span><Zap size={15} aria-hidden="true" /> {format(mission.xp)} {names.xp}</span>}
        {mission.rewards?.map(reward => <span key={reward.id} style={styleColor(reward.color)}>{reward.name}</span>)}
      </div>
      <div className="objective-actions">
        {ready && <button className="experience-button primary-action" type="button" disabled={disabled} onClick={() => void act(mission, 'claim')}><Check size={17} /> Claim</button>}
        {reroll && <button className="experience-button" type="button" disabled={disabled} onClick={() => void act(mission, 'reroll')}><RotateCcw size={16} /> Reroll</button>}
        {active && mission.game && game && <a href={routes.destinations + '/' + encodeURIComponent(gameRouteKey(game))}>Game details <ArrowUpRight size={14} /></a>}
        {active && mission.expires_at && <span className="objective-deadline"><Clock3 size={14} /> <Countdown expiry={mission.expires_at} serverNow={data?.server_now} /></span>}
      </div>
    </div>
  </article>;
}
