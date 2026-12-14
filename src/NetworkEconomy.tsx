import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { ArrowUpRight, Award, Check, Flame, Lock, RotateCcw, Shield, SlidersHorizontal, X, Zap } from 'lucide-react';
import { supabase } from './lib';
import { requestError } from './hangout';
import { useDestinationCatalog } from './useListedGames';
import './economy.css';

export const economyNames = {
  coin: 'CØIN', xp: 'XP', rep: 'REP', missions: 'THE RAP SHEET', ranks: 'REP RANKS',
  street: 'STREET CRED', stash: 'THE STASH', market: 'THE BLACK MARKET', symbol: 'Ø',
};

export const gameNames: Record<string, string> = {
  network: 'NetwØrk', 'killer-among-us': 'KILLEЯ AMØNG US', poker: 'PØKER',
  'guest-list': 'CRASHØUT GUEST ŁIST', nightmare: 'NIGHTMARE',
};

const rankIcons = { award: Award, flame: Flame, shield: Shield, zap: Zap } as const;
const rankIcon = (icon?: string) => icon && Object.prototype.hasOwnProperty.call(rankIcons, icon) ? rankIcons[icon as keyof typeof rankIcons] : Shield;

type Names = typeof economyNames;
type Rep = { xp: number; level: number; floor: number; next: number | null; rank: { name: string; color: string; icon: string } };
type RankTier = Rep['rank'] & { from: number; to: number };
type Milestone = { level: number; id: string; name: string; placeholder: boolean; status?: string; preview?: string | null };
type RepCatalog = { ranks: RankTier[]; milestones: Milestone[] };
type Reward = { id: string; name: string; rarity: string; color: string };
type Mission = {
  id: string | null; name: string; description: string; category: string; game: string | null;
  target: number; count: number; coin: number; xp: number; expires_at: string | null; status: string; rewards: Reward[];
};
type Item = {
  id: string; name: string; description: string; category: string; rarity: string; rarity_name: string;
  color: string; price: number | null; asset: string | null; preview: string | null; placeholder: boolean;
  featured: boolean; created_at: string; acquired_at: string | null; source: string; collection_name: string | null;
  games: string[]; equipped: string[]; eligible: boolean;
};
type ProfileCosmetics = {
  rep: { level: number; rank: Rep['rank'] } | null;
  items: Partial<Record<string, { name: string; asset: string | null; rarity: string; color: string }>>;
};

export function ProfileCosmeticSummary({ appearance }: { appearance?: ProfileCosmetics }) {
  if (!appearance) return null;
  const Icon = rankIcon(appearance.rep?.rank.icon);
  return <div className="economy-profile-cosmetics">
    {appearance.items.banner?.asset && <img className="economy-profile-banner" src={appearance.items.banner.asset}
      alt={appearance.items.banner.name} referrerPolicy="no-referrer" />}
    {appearance.rep && <span className="economy-rep" style={styleColor(appearance.rep.rank.color)}>
      <span><Icon size={16} aria-hidden="true" /> {appearance.rep.level}</span><b>{appearance.rep.rank.name}</b>
    </span>}
    {Object.entries(appearance.items).filter(([category]) => category !== 'banner').map(([category, item]) => item &&
      <span key={category} style={styleColor(item.color)} className="economy-profile-item">
        {item.asset && <img src={item.asset} alt="" referrerPolicy="no-referrer" />}
        {item.name} <small>{item.rarity}</small>
      </span>)}
  </div>;
}
export type { ProfileCosmetics };

type Economy = {
  enabled: boolean; names: Names; catalog: Item[]; stash?: Item[]; rep?: Rep; balance?: number; unclaimed?: number;
  missions?: Mission[]; daily_reset?: string; weekly_reset?: string; server_now?: string; reroll?: boolean;
  milestones?: Milestone[]; rep_catalog?: RepCatalog;
  history?: { id: string; delta: number; reason: string; source: string; created_at: string }[];
};

export async function economyRequest<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('NetwØrk services are unavailable.');
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

export function economySchemaMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'PGRST202';
}

export function useNetworkEconomy(userId?: string) {
  const [result, setResult] = useState<{ key: string; data?: Economy; error?: string }>();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  const key = userId || 'guest';
  useEffect(() => {
    let live = true;
    const read = () => {
      if (document.hidden) return;
      void economyRequest<Economy>(userId ? 'network_member_economy_v1' : 'network_economy_config_v1')
        .then(data => { if (live) setResult({ key, data }); })
        .catch(cause => {
          if (!live) return;
          setResult(economySchemaMissing(cause)
            ? { key, data: { enabled: false, names: economyNames, catalog: [] } }
            : { key, error: requestError(cause) });
        });
    };
    read();
    const timer = userId ? window.setInterval(read, 60000) : undefined;
    window.addEventListener('focus', read);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener('focus', read); };
  }, [key, revision, userId]);
  const own = result?.key === key ? result : undefined;
  return { ...own, names: { ...economyNames, ...own?.data?.names }, reload };
}
export type EconomyState = ReturnType<typeof useNetworkEconomy>;

const format = (n: number) => n.toLocaleString();
const title = (s: string) => s.replaceAll('-', ' ').replace(/^./, char => char.toUpperCase());
const styleColor = (color: string) => ({ '--economy-accent': color }) as CSSProperties;

export function EconomyBalance({ state }: { state: EconomyState }) {
  const { data, names } = state;
  if (!data?.enabled || data.balance === undefined) return null;
  return <a href="/stash" className="economy-balance" aria-label={format(data.balance) + ' ' + names.coin}>
    <span aria-hidden="true">{names.symbol}</span><b key={data.balance}>{format(data.balance)}</b>
  </a>;
}

export function equippedAvatar(state: EconomyState) {
  if (!state.data?.enabled) return undefined;
  return state.data.stash?.find(item => item.category === 'avatar' && item.equipped.includes('network'))?.asset ?? undefined;
}

export function RepBadge({ state, compact = false }: { state: EconomyState; compact?: boolean }) {
  if (!state.data?.enabled || !state.data.rep) return null;
  const { rep } = state.data;
  const Icon = rankIcon(rep.rank.icon);
  return <a className={'economy-rep' + (compact ? ' compact' : '')} href="/progression" style={styleColor(rep.rank.color)}
    aria-label={state.names.rep + ' level ' + rep.level + ' · ' + rep.rank.name}>
    <span><Icon size={17} aria-hidden="true" /> {rep.level}</span><b>{rep.rank.name}</b>
  </a>;
}

function Countdown({ expiry, serverNow }: { expiry: string; serverNow?: string }) {
  const due = Date.parse(expiry);
  const [now, setNow] = useState(Date.now);
  const offset = useRef(0);
  useEffect(() => {
    offset.current = serverNow ? Date.parse(serverNow) - Date.now() : 0;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [serverNow]);
  const minutes = Math.max(0, Math.floor((due - now - offset.current) / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const remaining = minutes % 60;
  const label = days ? `${days}d ${hours}h` : hours ? `${hours}h ${remaining}m` : remaining ? `${remaining}m` : '<1m';
  return <time dateTime={expiry} title={new Date(expiry).toLocaleString()}>{label}</time>;
}

const historical = ['claimed', 'expired', 'replaced'];

export function RapSheet({ state, signedIn, onSignIn, streetOnly = false }: {
  state: EconomyState; signedIn: boolean; onSignIn: () => void; streetOnly?: boolean;
}) {
  const { data, names } = state;
  const { games } = useDestinationCatalog();
  const [category, setCategory] = useState('daily');
  const [showFilters, setShowFilters] = useState(false);
  const [status, setStatus] = useState('all');
  const [game, setGame] = useState('all');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const missions = data?.missions ?? [];
  const currentCategory = streetOnly ? 'street' : category;
  const categories = [
    { id: 'daily', label: 'Daily' },
    { id: 'weekly', label: 'Weekly' },
    { id: 'street', label: names.street },
    ...(missions.some(item => item.category === 'event') ? [{ id: 'event', label: 'Event' }] : []),
  ];
  const dailyReset = Date.parse(data?.daily_reset ?? '');
  const current = missions.filter(item => {
    const end = Date.parse(item.expires_at ?? '');
    return item.category === 'daily' && end <= dailyReset && end > dailyReset - 86400000 &&
      !['expired', 'replaced'].includes(item.status);
  });
  const completed = current.filter(item => ['claimed', 'completed'].includes(item.status)).length;
  const destinations = Array.from(new Set(missions.filter(item => item.category === currentCategory).map(item => item.game ?? 'network')));
  const gameName = (slug: string) => games.find(row => row.slug === slug)?.name ?? gameNames[slug] ?? title(slug);
  const visible = missions.filter(item => item.category === currentCategory &&
    (status === 'all' || status === item.status) && (game === 'all' || game === (item.game ?? 'network')));
  const archive = status === 'all' ? visible.filter(item => historical.includes(item.status)) : [];
  const active = status === 'all' ? visible.filter(item => !historical.includes(item.status)) : visible;
  const expiry = currentCategory === 'daily' ? data?.daily_reset : currentCategory === 'weekly' ? data?.weekly_reset : undefined;

  function selectCategory(next: string) {
    setCategory(next);
    setGame('all');
    setStatus('all');
    setShowFilters(false);
  }

  function tabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offsets: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: categories.length - 1 };
    const offset = offsets[event.key];
    if (offset === undefined) return;
    event.preventDefault();
    const next = categories[(offset + categories.length) % categories.length].id;
    selectCategory(next);
    document.getElementById('mission-tab-' + next)?.focus();
  }

  async function action(mission: Mission, operation: 'claim' | 'reroll') {
    if (!mission.id || busy) return;
    if (operation === 'reroll' && !window.confirm('Replace this daily and use today’s free reroll?')) return;
    setBusy(mission.id); setError(''); setNotice('');
    try {
      await economyRequest('network_' + operation + '_v1', { p_id: mission.id });
      setNotice(operation === 'claim' ? 'Rewards claimed for ' + mission.name + '.' : 'Daily mission replaced.');
      state.reload();
    } catch (reason) { setError(requestError(reason)); } finally { setBusy(''); }
  }

  function card(mission: Mission) {
    const canProgress = ['available', 'in progress'].includes(mission.status);
    const canReroll = mission.category === 'daily' && !!data?.reroll && canProgress && !!mission.id;
    return <article className="mission-card" key={mission.id ?? mission.name} data-status={mission.status}>
      <header>
        <span className="mission-game">{mission.game ? gameName(mission.game) : 'NETWØRK'}</span>
        {!canProgress && <span className="mission-state">{title(mission.status)}</span>}
      </header>
      <h2>{mission.name}</h2><p>{mission.description}</p>
      <div className="economy-progress"><progress aria-label={'Progress for ' + mission.name} value={mission.count}
        max={mission.target} /><span>{mission.count} / {mission.target}</span></div>
      <div className="mission-footer">
        <div className="mission-rewards">
          {!!mission.coin && <span>{format(mission.coin)} {names.coin}</span>}
          {!!mission.xp && <span>{format(mission.xp)} {names.xp}</span>}
          {mission.rewards.map(reward => <span key={reward.id} style={styleColor(reward.color)}>{reward.name}</span>)}
        </div>
        <div className="mission-actions">
          {mission.status === 'completed' && mission.id && <button type="button" className="mission-claim" disabled={!!busy}
            onClick={() => void action(mission, 'claim')}><Check size={15} /> Claim</button>}
          {canReroll && <button type="button" className="mission-tool" disabled={!!busy}
            onClick={() => void action(mission, 'reroll')}><RotateCcw size={14} /> Reroll</button>}
          {mission.game && canProgress && <a className="mission-tool" href={'/games/' + encodeURIComponent(mission.game)}>
            Game <ArrowUpRight size={14} /></a>}
        </div>
      </div>
    </article>;
  }

  return <section className="economy-page mission-dossier">
    <header className="app-page-title"><h1>{streetOnly ? names.street : names.missions}</h1></header>
    {!signedIn ? <button className="hangout-action" onClick={onSignIn}>Sign in to view your missions</button>
      : state.error ? <p role="alert">{state.error} <button onClick={state.reload}>Try again</button></p>
      : !data ? <p role="status">Loading missions…</p>
      : !data.enabled ? <p className="hangout-empty">Missions are currently unavailable.</p>
      : <>
        <div className="mission-summary">
          {!streetOnly && <span><strong>{completed}/{current.length}</strong> daily complete</span>}
          {expiry && <span>{currentCategory === 'weekly' ? 'Weekly' : 'Daily'} reset in <Countdown expiry={expiry} serverNow={data.server_now} /></span>}
          {!!data.unclaimed && !streetOnly && <span className="mission-unclaimed" aria-label="Unclaimed rewards">{data.unclaimed} to claim</span>}
        </div>
        <div className="mission-navigation">
          {!streetOnly && <div className="mission-tabs" role="tablist" aria-label="Mission categories">
            {categories.map(({ id, label }, index) => <button key={id} type="button" role="tab"
              id={'mission-tab-' + id} aria-controls="mission-results" aria-selected={currentCategory === id}
              tabIndex={currentCategory === id ? 0 : -1} onKeyDown={event => tabKey(event, index)}
              onClick={() => selectCategory(id)}>{label}</button>)}
          </div>}
          <button type="button" className="mission-tool mission-filter" aria-expanded={showFilters} aria-controls="mission-filters"
            onClick={() => setShowFilters(value => !value)}><SlidersHorizontal size={16} /> Filters{(game !== 'all' || status !== 'all') && <span aria-label="Filters applied">•</span>}</button>
        </div>
        <div id="mission-filters" className="economy-controls mission-filters" hidden={!showFilters}>
          <label>Game<select value={game} onChange={event => setGame(event.target.value)}>
            <option value="all">All games</option>{destinations.map(slug => <option key={slug} value={slug}>{gameName(slug)}</option>)}
          </select></label>
          <label>Status<select value={status} onChange={event => setStatus(event.target.value)}>
            <option value="all">All statuses</option>{['available', 'in progress', 'completed', 'claimed', 'expired', 'replaced', 'locked'].map(item =>
              <option key={item} value={item}>{title(item)}</option>)}
          </select></label>
          {(game !== 'all' || status !== 'all') && <button className="mission-tool" type="button"
            onClick={() => { setGame('all'); setStatus('all'); }}>Clear filters</button>}
        </div>
        {notice && <p className="auth-message" role="status">{notice}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div id="mission-results" role={streetOnly ? undefined : 'tabpanel'}
          aria-labelledby={streetOnly ? undefined : 'mission-tab-' + currentCategory}>
          {active.length ? <div className="mission-list">{active.map(card)}</div> :
            <p className="hangout-empty">{visible.length ? 'All current missions are complete.' : 'No missions match this selection.'}</p>}
          {!!archive.length && <details className="mission-history">
            <summary>Mission history ({archive.length})</summary><div className="mission-list">{archive.map(card)}</div>
          </details>}
        </div>
      </>}
  </section>;
}

export function RepRoadmap({ state, signedIn, onSignIn }: {
  state: EconomyState; signedIn: boolean; onSignIn: () => void;
}) {
  const { data, names } = state;
  const [catalog, setCatalog] = useState<RepCatalog>();
  const [preview, setPreview] = useState<Milestone>();
  const dialog = useRef<HTMLDialogElement>(null);
  const rep = data?.enabled ? data.rep : undefined;
  useEffect(() => {
    if (!signedIn || !data?.enabled) return;
    let current = true;
    void economyRequest<Economy>('network_economy_config_v1').then(result => {
      if (current) setCatalog(result?.rep_catalog);
    }).catch(() => { if (current) setCatalog(undefined); });
    return () => { current = false; };
  }, [signedIn, data?.enabled]);
  useEffect(() => {
    if (preview && !dialog.current?.open) dialog.current?.showModal();
  }, [preview]);
  const publicCatalog = data?.enabled ? data.rep_catalog ?? catalog : undefined;
  const catalogItems = new Map(publicCatalog?.milestones.map(item => [item.id, item]));
  const milestones = (data?.milestones ?? publicCatalog?.milestones ?? []).map(item => ({
    ...item, preview: catalogItems.get(item.id)?.preview ?? item.preview,
  }));
  const upcoming = milestones.filter(item => !item.status || item.status === 'locked' || item.status === 'available');
  const unlocked = milestones.filter(item => item.status === 'unlocked' || item.status === 'equipped');

  function list(items: Milestone[]) {
    return <ol className="economy-roadmap">{items.map(item => <li key={item.id}>
      <strong>{item.level}</strong><span>{item.name}{item.placeholder && <small>Artwork pending</small>}</span>
      <span>{item.status === 'locked' && <Lock size={13} aria-hidden="true" />}{item.status && title(item.status)}
        {item.preview && !item.placeholder && <button type="button" className="mission-tool"
          aria-label={'Preview ' + item.name} onClick={() => setPreview(item)}>Preview</button>}</span>
    </li>)}</ol>;
  }

  return <section className="economy-page rep-page">
    <header className="app-page-title"><h1>{names.rep} Progression</h1></header>
    {rep ? <div className="economy-rep-summary">
      <div><RepBadge state={state} /><strong>{format(rep.xp)} lifetime {names.xp}</strong></div>
      <progress aria-label={names.xp + ' to next level'} value={rep.next === null ? 1 : rep.xp - rep.floor}
        max={rep.next === null ? 1 : rep.next - rep.floor} />
      <span>{rep.next === null ? 'Level cap reached' : format(rep.next - rep.xp) + ' ' + names.xp + ' to level ' + (rep.level + 1)}</span>
    </div> : !signedIn ? <button className="hangout-action" onClick={onSignIn}>Sign in to see your {names.rep}</button>
      : <p role={state.error ? 'alert' : 'status'}>{state.error ?? (data ? 'Progression is currently unavailable.' : 'Loading progression…')}</p>}
    <div className="rep-columns">
      <section aria-labelledby="rep-upcoming"><h2 id="rep-upcoming">Upcoming rewards</h2>
        {upcoming.length ? list(upcoming) : <p>No upcoming rewards to display.</p>}
        <h2>Unlocked rewards</h2>
        {unlocked.length ? <>{list(unlocked)}<a className="hub-link" href="/stash">Manage rewards in {names.stash}</a></> :
          <p>{signedIn ? 'Your unlocked rewards will appear here.' : 'Sign in to see your unlocked rewards.'}</p>}
      </section>
      <section aria-labelledby="rep-ranks"><h2 id="rep-ranks">{names.ranks}</h2>
        {publicCatalog?.ranks.length ? <ol className="rep-tiers">{publicCatalog.ranks.map(tier => {
          const Icon = rankIcon(tier.icon);
          return <li key={tier.from} aria-current={rep && rep.level >= tier.from && rep.level <= tier.to ? 'true' : undefined}>
            <Icon size={16} style={{ color: tier.color }} aria-hidden="true" />
            <strong>{tier.name}</strong><small>{tier.from === tier.to ? tier.from : tier.from + '–' + tier.to}</small>
          </li>;
        })}</ol> : <p>Rank details are unavailable.</p>}
      </section>
    </div>
    <dialog ref={dialog} className="economy-dialog" aria-labelledby="rep-preview-title" onClose={() => setPreview(undefined)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      {preview && <div className="economy-card">
        <button type="button" className="app-icon" aria-label="Close preview" onClick={() => dialog.current?.close()}><X size={20} /></button>
        <h2 id="rep-preview-title">{preview.name}</h2>
        <img className="economy-preview" src={preview.preview ?? undefined} alt={preview.name} referrerPolicy="no-referrer" />
        <p>Level {preview.level}</p>
      </div>}
    </dialog>
  </section>;
}

export function CosmeticMarket({ state, mode, signedIn, onSignIn, initialGame }: {
  state: EconomyState; mode: 'market' | 'stash'; signedIn: boolean; onSignIn: () => void; initialGame?: string;
}) {
  const { data, names } = state;
  const { games } = useDestinationCatalog();
  const [game, setGame] = useState(initialGame ?? 'all');
  const [rarity, setRarity] = useState('all');
  const [category, setCategory] = useState('all');
  const [view, setView] = useState<Item>();
  const [context, setContext] = useState('network');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const purchase = useRef<{ item: string; quote: number; request: string }>();
  const isStash = mode === 'stash';
  const items = (isStash ? data?.stash : data?.catalog) ?? [];
  const owned = new Set((data?.stash ?? []).map(item => item.id));
  const destinations = { ...gameNames, ...Object.fromEntries(games.filter(row => !gameNames[row.slug]).map(row => [row.slug, row.name])) };
  const visible = items.filter(item => (rarity === 'all' || rarity === item.rarity) && (category === 'all' || category === item.category)
    && (game === 'all' || (game === 'featured' && item.featured)
      || (game === 'new' && Date.now() - Date.parse(item.created_at) < 30 * 86400000)
      || (game === 'network' && !item.games.length) || item.games.includes(game)));
  const itemView = view ? items.find(item => item.id === view.id) ?? view : undefined;
  useEffect(() => {
    if (view && !dialog.current?.open) dialog.current?.showModal();
  }, [view]);

  function open(item: Item) {
    const supported = item.games.length ? item.games : ['network', ...Object.keys(destinations).filter(id => id !== 'network')];
    setContext(supported[0]);
    setError(''); setNotice('');
    setView(item);
  }

  async function change(item: Item) {
    if (!signedIn) { dialog.current?.close(); onSignIn(); return; }
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (isStash) {
        const equipped = item.equipped.includes(context);
        await economyRequest('network_equip_v1', { p_context: context, p_category: item.category, p_item: equipped ? null : item.id });
        setNotice(equipped ? 'Cosmetic unequipped.' : 'Cosmetic equipped.');
      } else if (item.price !== null) {
        const current = purchase.current;
        const request = current?.item === item.id && current.quote === item.price ? current.request : crypto.randomUUID();
        purchase.current = { item: item.id, quote: item.price, request };
        await economyRequest('network_purchase_v1', { p_product: item.id, p_request: request, p_quote: item.price });
        purchase.current = undefined;
        setNotice(item.name + ' added to ' + names.stash + '.');
      }
      dialog.current?.close();
      state.reload();
    } catch (cause) { setError(requestError(cause)); } finally { setBusy(false); }
  }

  return <section className="social-page economy-page">
    <header className="economy-heading app-page-title"><h1>{isStash ? names.stash : names.market}</h1>
      <a className="hub-link" href={isStash ? '/black-market' : '/stash'}>{isStash ? names.market : names.stash}</a>
      {isStash && signedIn && <a className="hub-link" href="/settings/account">Edit profile</a>}
    </header>
    {notice && <p role="status" className="auth-message">{notice}</p>}
    {isStash && !signedIn ? <button className="hangout-action" onClick={onSignIn}>Sign in to view your inventory</button>
      : state.error ? <p role="alert">{state.error} <button onClick={state.reload}>Try again</button></p>
      : !data ? <p role="status">Loading cosmetics…</p>
      : !data.enabled ? <p className="hangout-empty">NetwØrk cosmetics are currently unavailable.</p>
      : <>
        <div className="economy-controls">
          <label>Collection view<select value={game} onChange={event => setGame(event.target.value)}>
            <option value="all">All cosmetics</option>
            {!isStash && <><option value="featured">Featured</option><option value="new">New arrivals</option></>}
            {Object.entries(destinations).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
          <label>Rarity<select value={rarity} onChange={event => setRarity(event.target.value)}><option value="all">All rarities</option>
            {[...new Map(items.map(item => [item.rarity, item.rarity_name]))].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
          <label>Item type<select value={category} onChange={event => setCategory(event.target.value)}><option value="all">All item types</option>
            {[...new Set(items.map(item => item.category))].sort().map(id => <option key={id} value={id}>{title(id)}</option>)}
          </select></label>
        </div>
        {visible.length ? <div className="economy-grid">{visible.map(item => <article className="economy-card economy-item" key={item.id} style={styleColor(item.color)}>
          <ItemPreview item={item} />
          <div className="economy-meta"><span>{item.rarity_name}</span><span>{title(item.category)}</span></div>
          <h2>{item.name}</h2>
          {item.collection_name && <small>{item.collection_name}</small>}
          <p>{item.games.length ? item.games.map(id => destinations[id] ?? title(id)).join(' · ') : 'NetwØrk-wide'}</p>
          <div className="economy-card-actions">
            {isStash ? <small>{item.equipped.length ? 'Equipped · ' : ''}{item.source === 'purchase' ? 'Purchased' : 'Earned'} {item.acquired_at && new Date(item.acquired_at).toLocaleDateString()}</small>
              : <strong>{owned.has(item.id) ? 'Owned' : item.price !== null && names.symbol + ' ' + format(item.price)}</strong>}
            <button className="hangout-action" onClick={() => open(item)} aria-label={'Preview ' + item.name}>Preview</button>
          </div>
        </article>)}</div> : <p className="hangout-empty">No cosmetics match this selection.</p>}
        {isStash && <details className="economy-history"><summary>{names.coin} transaction history</summary>
          {data.history?.length ? <ul>{data.history.map(row => <li key={row.id}>
            <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleDateString()}</time><span>{row.reason}</span>
            <strong>{row.delta > 0 ? '+' : '−'}{format(Math.abs(row.delta))} {names.coin}</strong>
          </li>)}</ul> : <p>No transactions yet.</p>}
        </details>}
      </>}
    <dialog className="economy-dialog" ref={dialog} onClose={() => setView(undefined)} aria-labelledby="economy-item-heading">
      {itemView && <article className="economy-card economy-item" style={styleColor(itemView.color)}>
        <ItemPreview item={itemView} />
        <span className="economy-meta">{itemView.rarity_name}</span><h2 id="economy-item-heading">{itemView.name}</h2>
        <p>{itemView.description}</p>
        {games.some(game => itemView.games.includes(game.slug)) && <div className="app-home-links">
          {games.filter(game => itemView.games.includes(game.slug)).map(game =>
            <a key={game.slug} href={'/games/' + encodeURIComponent(game.slug)} onClick={() => dialog.current?.close()}>{game.name}</a>)}
        </div>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {isStash && !itemView.placeholder && itemView.category !== 'bundle' && <label>Equip in<select value={context} onChange={event => setContext(event.target.value)}>
          {(itemView.games.length ? itemView.games : Object.keys(destinations)).map(slug => <option key={slug} value={slug}>{destinations[slug] ?? title(slug)}</option>)}
        </select></label>}
        {!isStash && signedIn && (owned.has(itemView.id) ? <p>Already owned</p> : !itemView.eligible ? <p>Ownership requirement applies.</p>
          : (data?.balance ?? 0) < (itemView.price ?? Infinity) && <p>Insufficient {names.coin}</p>)}
        <div className="economy-card-actions">
          <button className="hangout-action" onClick={() => dialog.current?.close()}>Close</button>
          {isStash ? !itemView.placeholder && itemView.category !== 'bundle' && <button className="hangout-action" disabled={busy} onClick={() => void change(itemView)}>
            {itemView.equipped.includes(context) ? 'Unequip' : 'Equip'}
          </button> : <button className="hangout-action" onClick={() => void change(itemView)}
            disabled={busy || (signedIn && (owned.has(itemView.id) || !itemView.eligible || (data?.balance ?? 0) < (itemView.price ?? Infinity)))}>
            {signedIn && itemView.price !== null ? 'Confirm purchase · ' + format(itemView.price) + ' ' + names.coin : 'Sign in to purchase'}
          </button>}
        </div>
      </article>}
    </dialog>
  </section>;
}

function ItemPreview({ item }: { item: Item }) {
  const asset = item.preview ?? item.asset;
  return asset && !item.placeholder ? <img className="economy-preview" src={asset} alt={item.name} loading="lazy" referrerPolicy="no-referrer" />
    : <div className="economy-preview placeholder">{item.placeholder ? 'Artwork pending' : 'Preview unavailable'}</div>;
}
