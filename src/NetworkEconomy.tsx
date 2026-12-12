import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowUpRight, Award, Check, ClipboardList, Flame, Lock, RotateCcw, Shield, Zap } from 'lucide-react';
import { supabase } from './lib';
import { requestError } from './hangout';
import useListedGames from './useListedGames';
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
  milestones?: { level: number; id: string; name: string; placeholder: boolean; status: string }[];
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
  return <a href="#stash" className="economy-balance" aria-label={format(data.balance) + ' ' + names.coin}>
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
  return <a className={'economy-rep' + (compact ? ' compact' : '')} href="#rankings" style={styleColor(rep.rank.color)}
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
  const seconds = Math.max(0, Math.floor((due - now - offset.current) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return <time dateTime={expiry} title={new Date(expiry).toLocaleString()}>{hours}h {String(minutes).padStart(2, '0')}m</time>;
}

export function RapSheet({ state, signedIn, onSignIn }: { state: EconomyState; signedIn: boolean; onSignIn: () => void }) {
  const { data, names } = state;
  const { games } = useListedGames();
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [game, setGame] = useState('all');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const missions = data?.missions ?? [];
  const categories: Record<string, string> = { daily: 'DAILY', weekly: 'WEEKLY', street: names.street, event: 'EVENT' };
  const destinations = Array.from(new Set(missions.map(mission => mission.game ?? 'network')));
  const gameName = (slug: string) => gameNames[slug] ?? games.find(row => row.slug === slug)?.name ?? title(slug);
  const visible = missions.filter(mission => (category === 'all' || category === mission.category)
    && (status === 'all' || status === mission.status) && (game === 'all' || game === (mission.game ?? 'network')));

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

  return <section className="social-page economy-page">
    <header className="economy-heading"><ClipboardList size={22} aria-hidden="true" /><h1>{names.missions}</h1><RepBadge state={state} /></header>
    {!signedIn ? <button className="hangout-action" onClick={onSignIn}>Sign in to view your missions</button>
      : state.error ? <p role="alert">{state.error} <button onClick={state.reload}>Try again</button></p>
      : !data ? <p role="status">Loading missions…</p>
      : !data.enabled ? <p className="hangout-empty">Missions are currently unavailable.</p>
      : <>
        <div className="economy-reset">
          <span>Daily reset {data.daily_reset && <Countdown expiry={data.daily_reset} serverNow={data.server_now} />}</span>
          <span>Weekly reset {data.weekly_reset && <Countdown expiry={data.weekly_reset} serverNow={data.server_now} />}</span>
          <span>{data.reroll ? '1 free daily reroll' : 'Daily reroll used'}</span>
        </div>
        <div className="economy-controls">
          <label>Category<select value={category} onChange={event => setCategory(event.target.value)}>
            <option value="all">All categories</option>{Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <label>Game<select value={game} onChange={event => setGame(event.target.value)}>
            <option value="all">All games</option>{destinations.map(slug => <option key={slug} value={slug}>{gameName(slug)}</option>)}
          </select></label>
          <label>Status<select value={status} onChange={event => setStatus(event.target.value)}>
            <option value="all">All statuses</option>{['available', 'in progress', 'completed', 'claimed', 'expired', 'replaced', 'locked'].map(item =>
              <option key={item} value={item}>{title(item)}</option>)}
          </select></label>
        </div>
        {notice && <p className="auth-message" role="status">{notice}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {visible.length ? <div className="economy-grid">
          {visible.map(mission => <article className="economy-card" key={mission.id ?? mission.name} data-status={mission.status}>
            <div className="economy-meta"><span>{categories[mission.category]} / {mission.game ? gameName(mission.game) : 'NETWØRK'}</span><span>{title(mission.status)}</span></div>
            <h2>{mission.name}</h2><p>{mission.description}</p>
            <div className="economy-progress"><progress aria-label={'Progress for ' + mission.name} value={mission.count} max={mission.target} /><span>{mission.count} / {mission.target}</span></div>
            <div className="economy-rewards">
              {!!mission.coin && <span>{names.symbol} {format(mission.coin)} {names.coin}</span>}
              {!!mission.xp && <span>{format(mission.xp)} {names.xp}</span>}
              {mission.rewards.map(reward => <span key={reward.id} style={styleColor(reward.color)}>{reward.name}</span>)}
            </div>
            <div className="economy-card-actions">
              {mission.expires_at && !['completed','claimed'].includes(mission.status) && <small>Ends {new Date(mission.expires_at).toLocaleString()}</small>}
              {mission.status === 'completed' && <button className="hangout-action" disabled={!!busy} onClick={() => void action(mission, 'claim')}><Check size={15} /> Claim</button>}
              {mission.category === 'daily' && data.reroll && ['available','in progress'].includes(mission.status) &&
                <button className="hangout-action" disabled={!!busy} onClick={() => void action(mission, 'reroll')}><RotateCcw size={14} /> Reroll</button>}
              {mission.game && ['available','in progress'].includes(mission.status) && <a className="hangout-action" href="#destinations">Find game <ArrowUpRight size={14} /></a>}
            </div>
          </article>)}
        </div> : <p className="hangout-empty">{category === 'event' ? 'No event missions are scheduled.' : 'No missions match this selection.'}</p>}
      </>}
  </section>;
}

export function RepRoadmap({ state }: { state: EconomyState }) {
  const { data, names } = state;
  if (!data?.enabled || !data.rep) return null;
  const { rep } = data;
  return <section className="social-page economy-page">
    <header className="economy-heading"><h1>{names.rep}</h1><RepBadge state={state} /></header>
    <div className="economy-rep-summary">
      <strong>{format(rep.xp)} {names.xp}</strong>
      <progress aria-label={names.xp + ' to next level'} value={rep.next === null ? 1 : rep.xp - rep.floor} max={rep.next === null ? 1 : rep.next - rep.floor} />
      <span>{rep.next === null ? 'Level cap reached' : format(rep.next - rep.xp) + ' ' + names.xp + ' to level ' + (rep.level + 1)}</span>
    </div>
    <h2>{names.ranks} · Level rewards</h2>
    <ol className="economy-roadmap">{data.milestones?.map(item => <li key={item.id}>
      <strong>{item.level}</strong><span>{item.name}{item.placeholder && <small>Artwork pending</small>}</span>
      <span>{item.status === 'locked' && <Lock size={13} aria-hidden="true" />}{title(item.status)}</span>
    </li>)}</ol>
  </section>;
}

export function CosmeticMarket({ state, mode, signedIn, onSignIn, initialGame }: {
  state: EconomyState; mode: 'market' | 'stash'; signedIn: boolean; onSignIn: () => void; initialGame?: string;
}) {
  const { data, names } = state;
  const { games } = useListedGames();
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
    <header className="economy-heading"><h1>{isStash ? names.stash : names.market}</h1><EconomyBalance state={state} /></header>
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
