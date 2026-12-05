import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Backpack, CircleDollarSign, Crosshair, Package, ShoppingBag, X } from 'lucide-react';
import { useMotion } from '../motion/Motion';
import { calendarDate, economyRpc, fetchAccount, fetchCatalog, fetchMissions, label, units,
  type Account, type Catalog, type Currency, type Experience, type Item, type Listing, type Mission, type Owned } from './api';
import './economy.css';

type Section = 'shop' | 'inventory' | 'missions';
type Selection = { listing: Listing } | { owned: Owned };
type Snapshot = { catalog: Catalog; account: Account | null; missions: Mission[] };

const sections = [
  { id: 'shop', title: 'Store', icon: ShoppingBag },
  { id: 'inventory', title: 'Inventory', icon: Backpack },
  { id: 'missions', title: 'Missions', icon: Crosshair },
] as const;

function Artwork({ image, alt }: { image?: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  return <div className="economy-art">
    {image && !failed ? <img src={image} alt={alt} loading="lazy" onError={() => setFailed(true)} />
      : <Package aria-hidden="true" />}
  </div>;
}

function CompatibilityList({ items, experiences }: { items: Item[]; experiences: Experience[] }) {
  const keys = [...new Set(items.flatMap(item => item.compatibility.map(c => c.experience)))];
  return <ul className="economy-tags" aria-label="Compatible experiences">
    {keys.map(key => <li key={key}>{experiences.find(e => e.key === key)?.name ?? label(key)}</li>)}
  </ul>;
}

function Detail({ selection, currency, experiences, account, onDismiss, onPurchase, onEquip, onSignIn, busy, error }: {
  selection: Selection; currency: Currency; experiences: Experience[]; account: Account | null;
  onDismiss: () => void; onPurchase: (listing: Listing) => void; onEquip: (target: string, slot: string, item: string | null) => void;
  onSignIn: () => void; busy: boolean; error: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => { if (node?.open) node.close(); };
  }, []);
  const listing = 'listing' in selection ? selection.listing : null;
  const owned = 'owned' in selection ? selection.owned : null;
  const items = listing?.items ?? (owned ? [owned.item] : []);
  const title = listing?.name ?? owned?.item.name ?? '';
  const image = listing?.image_url ?? items[0]?.image_url;
  const ownedCount = listing?.items.filter(item => account?.inventory.some(row => row.item.key === item.key)).length ?? 0;
  const canPurchase = currency.enabled && listing?.stock !== '0' && !ownedCount;
  return <dialog ref={dialog} className="economy-detail" aria-labelledby="economy-detail-title"
    onCancel={event => { event.preventDefault(); if (!busy) onDismiss(); }}>
    <header><h2 id="economy-detail-title">{title}</h2>
      <button type="button" className="economy-icon" aria-label="Close details" onClick={onDismiss} disabled={busy}><X size={20} /></button>
    </header>
    <Artwork key={image} image={image} alt={title} />
    <p>{listing?.description || owned?.item.description}</p>
    {owned && <p className="economy-caption">Acquired {calendarDate(owned.acquired_at)} · {owned.sources.map(label).join(', ')}
      {owned.quantity !== '1' && ` · ${owned.quantity} archived units`}</p>}
    {listing && items.length > 1 && <ul className="economy-contents" aria-label="Bundle contents">
      {items.map(item => <li key={item.key}>{item.name}</li>)}</ul>}
    <CompatibilityList items={items} experiences={experiences} />
    {owned && <div className="economy-compatibility">
      {owned.item.compatibility.map(mapping => {
        const equipped = account?.loadout.some(l => l.experience === mapping.experience && l.slot === mapping.slot && l.item === owned.item.key);
        return <div key={mapping.experience}>
          <span><strong>{experiences.find(e => e.key === mapping.experience)?.name ?? label(mapping.experience)}</strong>
            <small>{!mapping.available ? 'Representation unavailable' : mapping.slot ? label(mapping.slot)
              : mapping.access_rule === 'private_content' ? 'Private content entitlement' : 'Compatible item'}</small></span>
          {mapping.slot && mapping.available && <button className="social-action" disabled={busy} type="button"
            onClick={() => onEquip(mapping.experience, mapping.slot!, equipped ? null : owned.item.key)}>
            {equipped ? 'Unequip' : 'Equip'}</button>}
        </div>;
      })}
    </div>}
    {listing && <>
      <p className="economy-price">{units(listing.price, currency)}</p>
      {listing.ends_at && <p className="economy-caption">Available until {calendarDate(listing.ends_at)}</p>}
      {ownedCount > 0 && <p className="economy-caption">{ownedCount === items.length ? 'Already owned.' : 'You already own part of this bundle. Purchase is unavailable.'}</p>}
      {listing.stock === '0' && <p>Sold out.</p>}
      {account ? canPurchase && <div className="economy-actions">
        {confirm && <p>Spend {units(listing.price, currency)} from your Network balance?</p>}
        <button className="primary" type="button" disabled={busy}
          onClick={() => confirm ? onPurchase(listing) : setConfirm(true)}>
          {busy ? 'Confirming…' : confirm ? 'Confirm purchase' : 'Purchase'}
        </button>
      </div> : <button className="primary" type="button" onClick={onSignIn}>Sign in</button>}
    </>}
    {error && <p role="alert" className="auth-error">{error}</p>}
  </dialog>;
}

function BrowseControls({ catalog, game, setGame, category, setCategory, term, setTerm, children }: {
  catalog: Catalog; game: string; setGame: (value: string) => void;
  category: string; setCategory: (value: string) => void; term: string; setTerm: (value: string) => void; children?: ReactNode;
}) {
  const categories = new Map<string, string>();
  catalog.experiences.filter(e => !game || e.key === game).forEach(e => e.categories.forEach(c => categories.set(c.key, c.label)));
  return <div className="economy-filters">
    <label>Search<input type="search" placeholder="Search names or descriptions" value={term} onChange={e => setTerm(e.target.value)} /></label>
    <label>Experience<select value={game} onChange={e => { setGame(e.target.value); setCategory(''); }}>
      <option value="">All experiences</option>{catalog.experiences.map(e => <option key={e.key} value={e.key}>{e.name}</option>)}
    </select></label>
    <label>Category<select value={category} onChange={e => setCategory(e.target.value)}>
      <option value="">All categories</option>{[...categories].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select></label>
    {children}
  </div>;
}

function MissionCards({ snapshot, busy, onClaim }: { snapshot: Snapshot; busy: boolean; onClaim: (mission: Mission) => void }) {
  const [track, setTrack] = useState('');
  const [status, setStatus] = useState('available');
  const { catalog, missions } = snapshot;
  const matches = missions.filter(m => (!track || m.track === track) &&
    (!status || (status === 'available' ? ['active', 'claimable', 'locked'].includes(m.status) : ['claimed', 'expired'].includes(m.status))));
  return <>
    <div className="economy-filters">
      <label>Mission type<select value={track} onChange={e => setTrack(e.target.value)}>
        <option value="">All mission types</option>
        {['daily', 'weekly', 'game', 'network', 'cross-game', 'lifetime', 'seasonal', 'event', 'hidden', 'chain']
          .map(x => <option key={x} value={x}>{label(x)}</option>)}</select></label>
      <label>Status<select value={status} onChange={e => setStatus(e.target.value)}>
        <option value="available">Active and claimable</option><option value="history">History</option><option value="">All status</option>
      </select></label>
    </div>
    {!matches.length && <div className="economy-empty">No missions match this view.</div>}
    <div className="economy-missions">
      {matches.map(m => {
        const experience = catalog.experiences.find(x => x.key === m.experience);
        return <article className="economy-mission" key={m.run_id ?? m.id}>
          <div className="economy-mission-head"><div><p className="economy-caption">{label(m.track)}{experience ? ' · ' + experience.name : ''}</p>
            <h2>{m.title}</h2></div><span className="economy-status">{label(m.status)}</span></div>
          {m.description && <p>{m.description}</p>}
          {m.ends_at && <p className="economy-caption">Ends {new Date(m.ends_at).toLocaleString()}</p>}
          <ul className="economy-objectives">{m.objectives?.map(o => <li key={o.step}>
            <div><span>{o.label}</span><span>{o.progress} / {o.target}</span></div>
            <progress value={o.progress} max={o.target} aria-label={o.label} />
          </li>)}</ul>
          <div className="economy-rewards">{m.reward_currency !== '0' && <span>{units(m.reward_currency, catalog.currency)}</span>}
            {m.items.map(item => <span key={item.key}>{item.name}</span>)}</div>
          <div className="economy-actions">
            {m.status === 'claimable' && catalog.currency.enabled && <button type="button" className="primary" disabled={busy}
              onClick={() => onClaim(m)}>Claim reward</button>}
            {experience?.destination_slug && <a className="social-action" href="#destinations">Open game directory</a>}
            {m.experience === 'network' && <a className="social-action" href="#events">Open events</a>}
          </div>
        </article>;
      })}
    </div>
  </>;
}

export default function EconomyPanel({ section, userId, onSignIn }: { section: Section; userId?: string; onSignIn: () => void }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [term, setTerm] = useState('');
  const [game, setGame] = useState('');
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState('all');
  const [sorting, setSorting] = useState('relevance');
  const [selection, setSelection] = useState<Selection | null>(null);
  const request = useRef<{ listing: string; version: number; id: string }>();
  const generation = useRef(0);
  const engine = useMotion()?.engine;
  const signal = useRef<HTMLDivElement>(null);
  const missionProgress = useRef<Map<string, number>>();
  const active = sections.find(x => x.id === section)!;
  const values = { game, setGame, category, setCategory, term, setTerm };

  async function refresh(initial = false) {
    const current = ++generation.current;
    if (initial) setLoading(true);
    setError('');
    try {
      // Mission reads can finish a claim, so read the resulting balance after them.
      const catalog = fetchCatalog();
      const [data, missions] = await Promise.all([catalog, userId && section === 'missions' ? fetchMissions() : []]);
      const account = userId ? await fetchAccount() : null;
      if (generation.current === current) {
        if (section === 'missions') {
          const incoming = new Map(missions.filter(m => m.run_id).map(m => [
            m.run_id!, m.objectives?.reduce((total, objective) => total + objective.progress, 0) ?? 0,
          ]));
          const previous = missionProgress.current;
          if (previous && signal.current && [...incoming].some(([id, total]) => total > (previous.get(id) ?? 0))) {
            engine?.play('control', signal.current);
          }
          missionProgress.current = incoming;
        }
        setSnapshot({ catalog: data, account, missions });
      }
    } catch (cause) {
      if (generation.current === current) setError(cause instanceof Error ? cause.message : 'The Network could not refresh the economy.');
    } finally {
      if (generation.current === current) setLoading(false);
    }
  }

  useEffect(() => {
    void refresh(true);
    const onFocus = () => { if (!document.hidden) void refresh(); };
    window.addEventListener('focus', onFocus);
    const interval = userId && section === 'missions' ? window.setInterval(onFocus, 30_000) : undefined;
    return () => {
      generation.current += 1;
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [section, userId]);

  const needle = term.trim().toLowerCase();
  const byCategory = (item: Item) => (!category || item.category === category) &&
    (!game || item.compatibility.some(c => c.experience === game));
  const listings = (snapshot?.catalog.listings ?? []).filter(listing =>
    (!needle || [listing.name, listing.description, ...listing.items.map(item => item.name)].some(text => text.toLowerCase().includes(needle)))
    && listing.items.some(byCategory) && (filter !== 'featured' || listing.featured)
    && (filter !== 'new' || Date.now()-Date.parse(listing.starts_at) <= 30*24*60*60*1000));
  if (filter === 'new' || sorting === 'new') listings.sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  if (sorting.startsWith('price')) listings.sort((a, b) => {
    const diff = BigInt(a.price)-BigInt(b.price);
    return (diff === 0n ? 0 : diff > 0n ? 1 : -1) * (sorting === 'price-asc' ? 1 : -1);
  });
  const inventory = (snapshot?.account?.inventory ?? []).filter(({ item }) => byCategory(item)
    && (!needle || (item.name + ' ' + item.description).toLowerCase().includes(needle)));
  const ownedKeys = useMemo(() => new Set(snapshot?.account?.inventory.map(o => o.item.key)), [snapshot?.account]);

  async function act(operation: () => Promise<unknown>, message: string, close = false) {
    if (busy) return;
    setBusy(true); setActionError(''); setNotice('');
    try {
      await operation();
      if (close) setSelection(null);
      setNotice(message);
      if (signal.current) engine?.play('control', signal.current);
      await refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'The Network could not complete the request.');
    } finally { setBusy(false); }
  }

  function buy(listing: Listing) {
    if (request.current?.listing !== listing.id || request.current?.version !== listing.version) {
      request.current = { listing: listing.id, version: listing.version, id: crypto.randomUUID() };
    }
    const p_request = request.current.id;
    void act(async () => {
      await economyRpc('economy_buy_v1', { p_listing: listing.id, p_version: listing.version, p_request });
      request.current = undefined;
    }, 'Purchase complete. Your items are in Inventory.', true);
  }

  function open(detail: Selection) { setSelection(detail); setActionError(''); }

  return <section className="economy" aria-labelledby="economy-title">
    <header className="economy-hero">
      <div><p className="economy-caption">CRASHØUT NETWØRK</p><h1 id="economy-title">{active.title}<span>.</span></h1>
        <p>{section === 'shop' ? 'Find customization and collectibles across the NetwØrk.' : section === 'inventory'
          ? 'Your items, wherever they’re supported.' : 'Track objectives and claim your rewards.'}</p></div>
      <div className="economy-balance" ref={signal} aria-live="polite"><CircleDollarSign size={21} aria-hidden="true" />
        <div><span>{snapshot?.catalog.currency.name || 'Network balance'}</span>
          <strong>{snapshot?.account ? units(snapshot.account.balance, snapshot.catalog.currency) : userId ? '—' : 'Sign in to view'}</strong></div>
      </div>
    </header>
    <nav className="economy-nav" aria-label="Economy">
      {sections.map(({ id, title, icon: Icon }) => <a key={id} href={'#'+id} aria-current={section === id ? 'page' : undefined}>
        <Icon size={17} aria-hidden="true" />{title}</a>)}
    </nav>
    {notice && <p role="status" className="auth-message">{notice}</p>}
    {(error || (!selection && actionError)) && <div className="auth-error" role="alert">
      {error || actionError} {error && <button type="button" className="social-action" onClick={() => void refresh(true)}>Retry</button>}
    </div>}
    {loading && !snapshot && <p role="status" className="economy-empty">Loading {active.title.toLowerCase()}…</p>}
    {snapshot && section === 'shop' && <>
      {!snapshot.catalog.currency.enabled && <p className="economy-empty">Purchasing is currently unavailable.</p>}
      <div className="economy-tabs" aria-label="Store collection">
        {([['all','All listings'],['featured','Featured'],['new','New releases']] as const).map(([key, name]) =>
          <button type="button" aria-pressed={filter === key} key={key} onClick={() => setFilter(key)}>{name}</button>)}
      </div>
      <BrowseControls catalog={snapshot.catalog} {...values}>
        <label>Sort<select value={sorting} onChange={e => setSorting(e.target.value)}>
          <option value="relevance">Featured first</option><option value="new">Newest first</option>
          <option value="price-asc">Price low to high</option><option value="price-desc">Price high to low</option>
        </select></label>
      </BrowseControls>
      {!listings.length && <div className="economy-empty">{snapshot.catalog.listings.length
        ? 'No listings match these filters.' : 'There are no published listings yet.'}</div>}
      <div className="economy-grid">
        {listings.map(l => <article className="economy-card" key={l.id}>
          <Artwork key={l.image_url ?? l.items[0]?.image_url} image={l.image_url ?? l.items[0]?.image_url} alt="" />
          <div className="economy-card-body">
            <p className="economy-caption">{l.items.length > 1 ? 'Bundle' : label(l.items[0].category)}{l.featured && ' · Featured'}</p>
            <h2>{l.name}</h2><CompatibilityList items={l.items} experiences={snapshot.catalog.experiences} />
            <div className="economy-card-footer"><strong>{l.items.every(i => ownedKeys.has(i.key)) ? 'Owned' : units(l.price, snapshot.catalog.currency)}</strong>
              <button type="button" className="social-action" onClick={() => open({ listing: l })}>View details<span className="sr-only"> for {l.name}</span></button></div>
          </div>
        </article>)}
      </div>
    </>}
    {snapshot && section !== 'shop' && !userId && <div className="economy-empty">
      <p>Sign in to view your {active.title.toLowerCase()}.</p><button className="primary" type="button" onClick={onSignIn}>Sign in</button></div>}
    {snapshot?.account && section === 'inventory' && <>
      <BrowseControls catalog={snapshot.catalog} {...values} />
      {!inventory.length && <div className="economy-empty">No items match this view.</div>}
      <div className="economy-grid">
        {inventory.map(row => <article className="economy-card" key={row.item.key}>
          <Artwork key={row.item.image_url} image={row.item.image_url} alt="" />
          <div className="economy-card-body">
            <p className="economy-caption">{label(row.item.category)}{row.item.rarity && ' · ' + row.item.rarity}</p><h2>{row.item.name}</h2>
            <CompatibilityList items={[row.item]} experiences={snapshot.catalog.experiences} />
            <div className="economy-card-footer"><strong>{snapshot.account?.loadout.some(l => l.item === row.item.key) ? 'Equipped' : 'Owned'}</strong>
              <button type="button" className="social-action" onClick={() => open({ owned: row })}>View item<span className="sr-only"> {row.item.name}</span></button></div>
          </div>
        </article>)}
      </div>
      <details className="economy-history"><summary>Purchase history</summary>
        {!snapshot.account.receipts.length && !snapshot.account.legacy_receipts.length && <p>No purchases yet.</p>}
        {snapshot.account.receipts.map(p => <p key={p.id}>{p.name} · {units(p.price, snapshot.catalog.currency)} · {calendarDate(p.at)}{p.refunded_at && ' · Refunded'}</p>)}
        {snapshot.account.legacy_receipts.map(p => <p key={p.id}>{p.name} · {p.total} {p.currency} · {calendarDate(p.at)} · Legacy</p>)}
      </details>
      {snapshot.account.legacy_wallets.length > 0 && <details className="economy-history"><summary>Archived game balances</summary>
        {snapshot.account.legacy_wallets.map(w => <p key={w.game + w.currency}>{label(w.game)} · {w.balance} {w.currency}
          {w.migrated ? ` · Migrated ${w.credited} units` : ' · Awaiting reconciliation'}</p>)}</details>}
    </>}
    {snapshot && userId && section === 'missions' && <MissionCards snapshot={snapshot} busy={busy}
      onClaim={m => void act(() => economyRpc('economy_claim_v1', { p_run: m.run_id }), 'Reward claimed.')} />}
    {selection && snapshot && <Detail selection={selection} currency={snapshot.catalog.currency} experiences={snapshot.catalog.experiences}
      account={snapshot.account} busy={busy} error={actionError} onDismiss={() => setSelection(null)}
      onSignIn={() => { setSelection(null); onSignIn(); }} onPurchase={buy}
      onEquip={(p_experience,p_slot,p_item) => void act(() => economyRpc('economy_equip_v1', { p_experience,p_slot,p_item }),
        p_item ? 'Item equipped.' : 'Item unequipped.')} />}
  </section>;
}
