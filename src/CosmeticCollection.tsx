import ExchangeTryOn, { canPreviewFigure, offerSet, offerTier } from './degen/ExchangeTryOn';
import LaunchExchange, { launchReview } from './degen/launch/LaunchExchange';
import { approvedCollections } from './degen/launch/data';
import { itemFromModelPath } from './degen/domain';
import { avatarName } from './degen/brand';
import { LifeAtmosphere, useLifeReveal } from './motion/Life';
import { useBrandCopy } from './brandLanguage';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Check, ChevronRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { EconomyBalance, economyRequest, format, styleColor, title, type EconomyState, type Item } from './NetworkEconomy';
import { DestinationPoster } from './DestinationPoster';
import { availabilityLabels, type DestinationCard, type Profile } from './NetworkHub';
import { gameCopy, gameLabel, gameRouteKey, matchesGame, useDestinationCatalog } from './useListedGames';
import { requestError } from './hangout';
import { routes } from './navigation';
import { experienceArt } from './experienceArt';
import { isProfileSlot, layoutById, layouts } from './profile/definitions';
import { useProfileLayouts } from './profile/ProfileStudio';
import ProfilePresentation, { ProfileLayoutPreview, type ProfileSlots } from './ProfilePresentation';
import './experience.css';

const exchangeViews = [
  ['featured', 'Featured'], ['new', 'New releases'], ['network', 'NetwØrk'], ['games', 'Games'], ['degen', avatarName], ['all', 'All items'], ['profile-layouts', 'Profile Layouts'],
];
const vaultViews = [['all', 'Collection'], ['network', 'NetwØrk'], ['games', 'Games'], ['equipped', 'Equipped'], ['recent', 'Recent'], ['degen', avatarName], ['profile-layouts', 'Profile Layouts']];
const recentlyReleased = (item: Item) => Date.now() - Date.parse(item.created_at) < 30 * 86_400_000;
const gameRoute = (base: string, slug: string) => base + '/' + encodeURIComponent(slug);
const profileCompatible = (item: Item) => isProfileSlot(item.category) && (!item.games.length || item.games.includes('network'));
const compatibleWith = (item: Item, game: string) => item.games.includes(game);
const degenItem = (item: Item) => item.collection_id?.startsWith('degen-') ?? false;
const rarityKey = (item: Item) => offerTier(item) ? 'degen-tier-' + offerTier(item) : item.rarity;
const rarityLabel = (item: Item) => offerTier(item) ? offerTier(item) + ' Tier' : item.rarity_name;
const netItem = (item: Item) => !item.games.length || item.games.includes('network');

export function CosmeticArt({ item, alternate = false }: { item: Item; alternate?: boolean }) {
  const { games } = useDestinationCatalog();
  const source = alternate ? item.asset : item.preview ?? item.asset;
  const [failed, setFailed] = useState('');
  return <figure className="cosmetic-art" data-category={item.category} data-study={!source || failed === source || item.placeholder}>
    {source && !item.placeholder && failed !== source
      ? <img key={source} src={source} alt={gameCopy(item.name, games)} loading="lazy" decoding="async" onError={() => setFailed(source)} referrerPolicy="no-referrer" />
      : <img src={experienceArt.study} alt="" loading="lazy" decoding="async" />}
  </figure>;
}

export function CollectionHeading({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="experience-heading"><h1>{title}</h1>{children}</header>;
}


type CollectionProps = {
  state: EconomyState; mode: 'exchange' | 'vault' | 'customize'; signedIn: boolean;
  onSignIn: () => void; detail?: string; initialCollection?: string; profile?: Profile | null; children?: ReactNode;
};

export default function CosmeticCollection({ state, mode, signedIn, onSignIn, detail, initialCollection, profile, children }: CollectionProps) {
  const { data, names } = state;
  const purchaseCopy = useBrandCopy('purchase');
  const vaultCopy = useBrandCopy('emptyVault');
  const reveal = useLifeReveal();
  const { games, loading } = useDestinationCatalog();
  const departments = games.filter(game => game.exchange_visible ?? game.availability !== 'coming_soon');
  const layoutProducts = useProfileLayouts();
  const market = mode === 'exchange';
  const customize = mode === 'customize';
  const base = market ? routes.shop : routes.stash;
  const views = market ? exchangeViews : vaultViews;
  const view = views.some(([key]) => key === detail) ? detail : undefined;
  const destination = detail && !view ? departments.find(game => matchesGame(game, detail)) : undefined;
  const unknownDepartment = !!detail && !view && !destination;
  const storefront = market && (!detail || detail === 'featured');
  const [search, setSearch] = useState('');
  const [rarity, setRarity] = useState('all');
  const [category, setCategory] = useState('all');
  const [collection, setCollection] = useState(initialCollection ?? 'all');
  const [filters, setFilters] = useState(false);
  const [selected, setSelected] = useState<Item>();
  const [context, setContext] = useState('network');
  const [step, setStep] = useState<'item' | 'confirm' | 'profile' | 'asset' | 'figure'>('item');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const actionPending = useRef(false);
  const purchase = useRef<{ item: string; quote: number; request: string }>();
  const stash = data?.stash ?? [];
  const owned = new Set(stash.map(item => item.id));
  const inventory = market ? (data?.catalog ?? []).filter(item => netItem(item) ||
    departments.some(game => compatibleWith(item, game.slug))) : customize ? stash.filter(profileCompatible) : stash;
  const publishedLaunch = inventory.some(item => {
    const collection = item.collection_id?.slice('degen-'.length);
    return item.category === 'bundle' && item.collection_id?.startsWith('degen-') && collection &&
      approvedCollections.has(collection) && item.asset === '/assets/degen/v5/' + collection + '.webp';
  });
  const launchStore = market && (storefront || view === 'degen') && (launchReview || publishedLaunch);
  const gameName = (slug: string) => gameLabel(games, slug);
  const activeView = view ?? (storefront ? 'featured' : 'all');
  const group = destination ? inventory.filter(item => compatibleWith(item, destination.slug))
    : inventory.filter(item => activeView === 'degen' ? degenItem(item) : activeView === 'profile-layouts' ? item.category === 'profile-layout' : activeView === 'network' ? netItem(item)
      : activeView === 'equipped' ? item.equipped.length > 0
        : activeView === 'new' ? recentlyReleased(item) : true);
  const uniqueCollections = [...new Set(group.map(item => item.collection_name).filter((name): name is string => !!name))];
  const query = search.trim().toLocaleLowerCase();
  const filtered = group.filter(item =>
    (destination?.availability !== 'disabled' || !market) &&
    (rarity === 'all' || rarityKey(item) === rarity) && (category === 'all' || item.category === category) &&
    (collection === 'all' || item.collection_name === collection) &&
    (!query || [item.name, item.description, item.collection_name, rarityLabel(item), title(item.category), ...item.games.map(gameName)]
      .some(value => value?.toLocaleLowerCase().includes(query))));
  const byDate = (a: Item, b: Item) => Date.parse(b.acquired_at ?? b.created_at) - Date.parse(a.acquired_at ?? a.created_at);
  const results = activeView === 'recent' || activeView === 'new' ? [...filtered].sort(byDate) : filtered;
  const showcase = storefront && !query && !filters && rarity === 'all' && category === 'all' && collection === 'all';
  const featured = results.filter(item => item.featured);
  const newReleases = results.filter(item => !item.featured && recentlyReleased(item)).slice(0, 4);
  const heroItem = featured[0];
  const featuredPoker = storefront && !inventory.length && departments.find(game => game.slug === 'poker' && game.availability === 'available');
  const collectionLink = (name: string) => routes.shop + '/all?' + new URLSearchParams({ collection: name });
  const item = selected && (inventory.find(value => value.id === selected.id) ?? selected);
  const ownedParts = new Set(stash.map(entry => itemFromModelPath(entry.asset)?.id).filter(Boolean));
  for (const listing of inventory) {
    const set = offerSet(listing);
    if (set && offerTier(listing) && set.setItems.every(id => ownedParts.has(id))) owned.add(listing.id);
  }
  const fittingSet = item && offerTier(item) && offerSet(item);
  const figurePreview = !!item && !item.placeholder && degenItem(item) && canPreviewFigure(item);
  const price = item?.price;
  const itemLayout = item?.layout_key ? layoutById(item.layout_key) : undefined;
  const insufficient = price != null && signedIn && (data?.balance ?? 0) < price;
  const canPurchase = !!item && !item.placeholder && inventory.some(value => value.id === item.id) && price != null &&
    !owned.has(item.id) && item.eligible && !insufficient && destination?.availability !== 'disabled';

  function contexts(item: Item) {
    const registered = games.filter(game => game.availability !== 'disabled' && game.availability !== 'private');
    const network = profileCompatible(item) ? ['network'] : [];
    const equipped = item.equipped.filter(slug => registered.some(game => game.slug === slug));
    return customize ? network : [...new Set([...network, ...equipped])];
  }

  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal();
  }, [selected]);

  const equippedProfile = Object.fromEntries(stash.filter(item => item.equipped.includes('network') && !item.placeholder)
    .map(item => [item.category, item])) as ProfileSlots;
  const profilePreview = item && profileCompatible(item) && !item.placeholder
    ? { ...equippedProfile, [item.category]: item } : equippedProfile;

  useEffect(() => {
    if (step === 'confirm') detailHeading.current?.focus();
  }, [step]);

  function inspect(item: Item) {
    setError('');
    if (!market) {
      const available = contexts(item);
      const equipped = item.equipped[0];
      setContext(equipped && available.includes(equipped) ? equipped : available[0] ?? '');
    }
    setStep(customize || item.category === 'profile-layout' ? 'profile' : 'item');
    setSelected(item);
  }

  async function apply(item: Item) {
    if (!signedIn) { dialog.current?.close(); onSignIn(); return; }
    if (actionPending.current || (market ? !canPurchase : !context || !contexts(item).includes(context) || !owned.has(item.id))) return;
    actionPending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (market && item.price !== null) {
        const previous = purchase.current;
        const request = previous?.item === item.id && previous.quote === item.price ? previous.request : crypto.randomUUID();
        purchase.current = { item: item.id, quote: item.price, request };
        await economyRequest('network_purchase_v1', { p_product: item.id, p_request: request, p_quote: item.price });
        purchase.current = undefined;
        setNotice(gameCopy(item.name, games) + ' added to ' + names.stash + '.');
      } else {
        const equipped = item.equipped.includes(context);
        await economyRequest('network_equip_v1', { p_context: context, p_category: item.category, p_item: equipped ? null : item.id });
        setNotice(gameCopy(item.name, games) + (equipped ? ' unequipped.' : ' equipped.'));
      }
      dialog.current?.close();
      state.reload();
    } catch (cause) {
      setError(requestError(cause));
      state.reload();
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  function tile(item: Item) {
    return <article className="cosmetic-tile" key={item.id} style={styleColor(item.color)}>
      <button type="button" onClick={() => inspect(item)} aria-label={'Preview ' + gameCopy(item.name, games)}>
        <CosmeticArt item={item} />
        <span className="cosmetic-copy">
          <span className="cosmetic-category">{title(item.category)} <span>{gameCopy(rarityLabel(item), games)}</span></span>
          <strong>{gameCopy(item.name, games)}</strong>
          <span className="cosmetic-foot">
            <span>{item.collection_name ? gameCopy(item.collection_name, games) : item.games.length ? item.games.map(gameName).join(' · ') : 'NetwØrk'}</span>
            <b>{market ? owned.has(item.id) ? 'Owned' : item.price == null ? 'Unavailable' : names.symbol + ' ' + format(item.price)
              : item.equipped.length ? 'Equipped' : 'Unequipped'}</b>
          </span>
        </span>
      </button>
    </article>;
  }

  function showGames(entries: DestinationCard[]) {
    return <div className="exchange-destinations">{entries.map(game => <a href={gameRoute(base, gameRouteKey(game))} key={game.slug}>
      <DestinationPoster destination={game} />
      <span><strong>{game.name}</strong>{game.availability && game.availability !== 'available' && <small>{availabilityLabels[game.availability]}</small>}</span>
      <ArrowUpRight aria-hidden="true" size={18} />
    </a>)}</div>;
  }

  return <section className={'experience collection-page ' + (customize ? 'customize-page' : market ? 'exchange-page' : 'vault-page')}>
    {launchStore ? <LaunchExchange inventory={inventory} stash={stash} inspect={inspect} coin={names.coin} department={!storefront} />
    : storefront ? <header className="experience-hero exchange-hero"><LifeAtmosphere feature ooze />
      <img className="experience-hero-art" src={experienceArt.exchange} alt="" fetchPriority="high" />
      <div className="experience-hero-currency"><EconomyBalance state={state} /></div>
      <div className="experience-hero-copy">
        <h1 aria-label={names.market}>THE<br />EXCHANGE<span aria-hidden="true">.</span></h1>
        <p>Cosmetics from across the NetwØrk.</p>
        <a className="experience-button primary-action" href={routes.shop + (inventory.length ? '/all' : '/games')}>
          {inventory.length ? 'Browse cosmetics' : 'Explore game shops'} <ArrowDownRight size={17} />
        </a>
      </div>
    </header> : destination && market ? <header className="experience-hero destination-hero"><LifeAtmosphere feature />
      <DestinationPoster destination={destination} eager />
      <div className="experience-hero-copy">
        <a href={routes.shop} className="experience-back"><ArrowLeft size={15} /> {names.market}</a>
        <h1>{destination.name}</h1>
        <div className="experience-inline">
          <span>{destination.availability ? availabilityLabels[destination.availability] : 'Game cosmetics'}</span>
          {destination.availability === 'available' && <a href={gameRoute(routes.destinations, gameRouteKey(destination))}>Game details <ArrowUpRight size={14} /></a>}
        </div>
      </div>
    </header> : !market && !customize ? <header className="experience-hero vault-hero"><LifeAtmosphere />
      <img className="experience-hero-art" src={experienceArt.vault} alt="" />
      <div className="experience-hero-copy"><h1>{destination?.name ?? names.stash}</h1>
        {data && signedIn && <p>{inventory.length} {inventory.length === 1 ? 'cosmetic' : 'cosmetics'} · {inventory.filter(item => item.equipped.length).length} equipped</p>}
        {signedIn && <a className="experience-button" href={routes.account + '/customize'}>Customize profile <ArrowUpRight size={16} /></a>}
      </div>
    </header> : <CollectionHeading title={customize ? 'Customize profile' : names.market}>
      <a className="experience-back" href={customize ? routes.account : routes.shop}><ArrowLeft size={15} /> {customize ? 'Account' : 'Storefront'}</a>
      {!customize && <EconomyBalance state={state} />}
    </CollectionHeading>}

    {notice && <div className="experience-notice life-feedback" data-launch-acquisition={launchStore || undefined} role="status"><Check size={18} /> <span>{notice}{market && <small className="life-quip">{purchaseCopy}</small>}</span> {market && <a href={routes.stash}>View {names.stash.toLowerCase()}</a>}</div>}
    {!customize && <nav className="experience-tabs" aria-label={market ? 'Exchange departments' : 'Vault views'}>
      {views.map(([key, label]) => <a key={key} href={key === (market ? 'featured' : 'all') ? base : gameRoute(base, key)}
        aria-current={!destination && key === activeView ? 'page' : undefined}>{label}</a>)}
    </nav>}

    {launchStore ? null : (!market && !signedIn) ? <div className="experience-empty"><h2>Your collection starts here.</h2><button type="button" className="experience-button" onClick={onSignIn}>Sign in</button></div>
      : unknownDepartment ? <p className="experience-empty">{loading ? 'Loading departments…' : 'This game department is unavailable.'}</p>
      : state.error ? <div className="experience-empty" role="alert"><p>{state.error}</p><button type="button" className="experience-button" onClick={state.reload}>Retry</button></div>
      : !data ? <p className="experience-loading" role="status">Loading cosmetics…</p>
      : !data.enabled ? <p className="experience-empty">NetwØrk cosmetics are currently unavailable.</p>
      : <>
        {activeView === 'profile-layouts' && <section className="experience-section">
          <h2>Profile Layouts</h2>
          <div className="profile-catalog">{layouts.filter(layout => market || layout.id === 'original' ||
            stash.some(item => item.layout_key === layout.id)).map(layout => {
            const product = layoutProducts.find(entry => entry.key === layout.id);
            const stored = stash.find(item => item.layout_key === layout.id);
            const offer = inventory.find(item => item.layout_key === layout.id);
            return <article key={layout.id}>
              <ProfileLayoutPreview id={layout.id} />
              <h3>{product?.name ?? layout.name}</h3>
              <p>{product?.description ?? layout.description}</p>
              <p>{layout.id === 'original' ? 'Free · Available to everyone' : (product?.rarity_name ?? layout.rarity) +
                (stored ? ' · Owned' : offer?.price ? ' · Available in The Exchange' : ' · Release details pending')}</p>
              <p>Artwork: {layout.artwork}</p>
              {offer ? <button className="experience-button" onClick={() => inspect(offer)}>{market ? 'View layout' : 'Manage layout'}</button>
                : <a href={routes.account + '/customize?layout=' + layout.id}>Preview in Studio</a>}
            </article>;
          })}</div>
        </section>}
        {customize && <div className="customize-stage"><ProfilePresentation profile={profile} slots={equippedProfile} rep={data?.rep} /></div>}
        {activeView === 'games' && !destination ? <section className="experience-section"><h2>{market ? 'Shop by game' : 'Collection by game'}</h2>
          {departments.length ? showGames(market ? departments : departments.filter(game => inventory.some(item => compatibleWith(item, game.slug)))) : <p>No games are listed.</p>}
        </section> : <>
          <div className="collection-tools">
            <label className="collection-search"><Search aria-hidden="true" size={19} />
              <input type="search" aria-label="Search cosmetics" placeholder="Search cosmetics" value={search} onChange={event => setSearch(event.target.value)} />
            </label>
            <button type="button" className="experience-button" aria-expanded={filters} aria-controls="collection-filters" onClick={() => setFilters(value => !value)}>
              <SlidersHorizontal size={16} /> Filters
            </button>
          </div>
          <div className="experience-filters" id="collection-filters" hidden={!filters}>
            <label>Category<select value={category} onChange={e => setCategory(e.target.value)}><option value="all">All categories</option>
              {[...new Set(group.map(item => item.category))].sort().map(name => <option key={name} value={name}>{title(name)}</option>)}
            </select></label>
            <label>Rarity<select value={rarity} onChange={e => setRarity(e.target.value)}><option value="all">All rarities</option>
              {[...new Map(group.map(item => [rarityKey(item), rarityLabel(item)]))].map(([id, name]) => <option key={id} value={id}>{gameCopy(name, games)}</option>)}
            </select></label>
            {uniqueCollections.length > 0 && <label>Collection<select value={collection} onChange={e => setCollection(e.target.value)}>
              <option value="all">All collections</option>{uniqueCollections.map(name => <option key={name}>{name}</option>)}
            </select></label>}
          </div>
          {showcase ? <>
            {featuredPoker && <section className="experience-section">
              <h2>Featured game collection</h2>
              <a className="exchange-game-feature" href={gameRoute(routes.shop, gameRouteKey(featuredPoker))}>
                <DestinationPoster destination={featuredPoker} />
                <span><small>Default design included</small><strong>{featuredPoker.name} table designs</strong>
                  <span>View collection <ArrowUpRight size={16} /></span></span>
              </a>
            </section>}
            {heroItem && <section className="experience-section">
              <div className="experience-section-title"><h2>{heroItem.collection_name ? gameCopy(heroItem.collection_name, games) : 'Featured cosmetics'}</h2><a href={routes.shop + '/all'}>Shop all <ChevronRight size={15} /></a></div>
              <div className="cosmetic-grid featured-grid">{featured.slice(0, 4).map(tile)}</div>
            </section>}
            <section className="experience-section"><div className="experience-section-title"><h2>Shop by game</h2><a href={routes.shop + '/games'}>All games <ChevronRight size={15} /></a></div>
              {departments.length ? showGames(departments) : <p className="experience-empty">No games are listed.</p>}
            </section>
            {newReleases.length > 0 && <section className="experience-section"><div className="experience-section-title"><h2>New releases</h2>
              <a href={routes.shop + '/new'}>See new releases <ChevronRight size={15} /></a></div><div className="cosmetic-grid">{newReleases.map(tile)}</div></section>}
            {uniqueCollections.length > 0 && <section ref={reveal} className="experience-section life-reveal"><h2>Collections</h2>
              <div className="exchange-collections">{uniqueCollections.map(name => {
                const cover = group.find(item => item.collection_name === name)!;
                return <a key={name} href={collectionLink(name)}>
                  <CosmeticArt item={cover} /><strong>{gameCopy(name, games)}</strong><ArrowUpRight size={17} />
                </a>;
              })}</div>
            </section>}
            {results.length > 0 && !featured.length && !newReleases.length && <section className="experience-section">
              <h2>Available cosmetics</h2><div className="cosmetic-grid">{results.slice(0, 4).map(tile)}</div>
            </section>}
            {!inventory.length && <p className="experience-empty">No NetwØrk cosmetics are on sale right now. Browse the game shops above.</p>}
          </> : <section className="experience-section">
            <h2>{customize ? 'Profile cosmetics' : collection !== 'all' ? gameCopy(collection, games) : market ? 'Cosmetics' : 'Your cosmetics'}</h2>
            {results.length ? <div className="cosmetic-grid">{results.map(tile)}</div> : <div className="experience-empty">
              <p>{query || category !== 'all' || rarity !== 'all' || collection !== 'all' ? 'No cosmetics match these filters.' :
                market ? 'No CØIN cosmetics are available in this collection.' : 'No cosmetics in this view yet.'}</p>
              {!market && !customize && !stash.length && <p className="life-quip">{vaultCopy}</p>}
              {!market && !query && <a href={routes.shop}>Explore {names.market.toLowerCase()} <ArrowUpRight size={15} /></a>}
            </div>}
          </section>}
        </>}
      </>}
    {activeView === 'degen' && <a className="experience-button" href={routes.degen}>Open {avatarName} Workshop <ArrowUpRight size={16} /></a>}
    {children}

    <dialog className="experience-dialog cosmetic-dialog" data-launch-purchase={launchStore || undefined} ref={dialog} aria-labelledby="cosmetic-title"
      onClose={() => setSelected(undefined)} onCancel={event => { if (busy) event.preventDefault(); }}
      onClick={event => { if (event.target === event.currentTarget && !busy) dialog.current?.close(); }}>
      {item && <div className="cosmetic-dialog-layout">
        <button className="experience-close" type="button" aria-label="Close item preview" disabled={busy} onClick={() => dialog.current?.close()}><X size={22} /></button>
        <div className="cosmetic-dialog-media" style={styleColor(item.color)}>
          {step === 'figure' && figurePreview ? <ExchangeTryOn item={item} /> : step === 'profile' ? <ProfilePresentation profile={profile} slots={profilePreview} rep={data?.rep} /> : <CosmeticArt item={item} alternate={step === 'asset'} />}
          {step !== 'confirm' && !item.placeholder && (figurePreview || profileCompatible(item) || !degenItem(item) && item.asset && item.preview && item.asset !== item.preview) &&
            <div className="preview-switch">
              <button type="button" aria-pressed={step === 'item'} onClick={() => setStep('item')}>Item</button>
              {figurePreview && <button type="button" aria-pressed={step === 'figure'} onClick={() => setStep('figure')}>Try on in 3D</button>}
              {profileCompatible(item) && <button type="button" aria-pressed={step === 'profile'} onClick={() => setStep('profile')}>On profile</button>}
              {!degenItem(item) && item.asset && item.preview && item.asset !== item.preview &&
                <button type="button" aria-pressed={step === 'asset'} onClick={() => setStep('asset')}>Alternate view</button>}
            </div>}
        </div>
        <div className="cosmetic-dialog-copy">
          <span className="cosmetic-category" style={styleColor(item.color)}>{title(item.category)} <span>{gameCopy(rarityLabel(item), games)}</span></span>
          <h2 id="cosmetic-title" ref={detailHeading} tabIndex={-1}>{step === 'confirm' ? 'Confirm purchase' : gameCopy(item.name, games)}</h2>
          {step === 'confirm' ? <>
            <p>{gameCopy(item.name, games)}</p>
            <dl className="purchase-breakdown"><div><dt>Price</dt><dd>{format(price ?? 0)} {names.coin}</dd></div>
              <div><dt>Balance after purchase</dt><dd>{format(Math.max(0, (data?.balance ?? 0) - (price ?? 0)))} {names.coin}</dd></div></dl>
          </> : <>
            {item.description && <p>{gameCopy(item.description, games)}</p>}
            {fittingSet && <p>{fittingSet.setItems.filter(id => ownedParts.has(id)).length} of {fittingSet.setItems.length} pieces owned · Price covers remaining pieces.</p>}
            {item.collection_name && <p className="cosmetic-tag">{gameCopy(item.collection_name, games)}</p>}
            {item.games.length ? <div className="experience-inline">{item.games.map(slug => {
              const game = departments.find(entry => matchesGame(entry, slug));
              return game ? <a key={slug} href={gameRoute(market ? routes.destinations : routes.shop, gameRouteKey(game))}
                onClick={() => dialog.current?.close()}>{game.name} <ArrowUpRight size={14} /></a> : <span key={slug}>{gameName(slug)}</span>;
            })}</div>
              : <p className="cosmetic-tag">NetwØrk-wide</p>}
            {!market && item.acquired_at && <p className="cosmetic-tag">Acquired {new Date(item.acquired_at).toLocaleDateString()}</p>}
            {!market && data?.catalog.some(entry => entry.id === item.id || item.collection_id && item.collection_id === entry.collection_id) &&
              <a href={item.collection_name ? collectionLink(item.collection_name)
                : item.games[0] ? gameRoute(routes.shop, item.games[0]) : routes.shop + '/network'}>
                {item.collection_name ? 'View collection' : 'Related in ' + names.market.toLowerCase()} <ArrowUpRight size={14} /></a>}
          </>}
          {itemLayout && <p>Artwork role: {itemLayout.artwork}. Equipping this layout keeps your other cosmetic selections.</p>}
          {step !== 'confirm' && degenItem(item) && <a href={routes.degen + '?' + new URLSearchParams(item.category === 'bundle'
            ? { set: item.collection_id!.slice(6) }
            : { item: item.asset?.split('/').at(-1)?.replace(/\.glb$/, '') ?? '' })}>Open in Workshop <ArrowUpRight size={14} /></a>}
          {error && <p className="experience-error" role="alert">{error}</p>}
          {market ? <div className="cosmetic-dialog-actions">
            {owned.has(item.id) ? <a className="experience-button" href={routes.stash}>Owned · View in Vault</a>
              : !item.eligible ? <p>This cosmetic requires another item in your collection.</p>
              : price == null ? <p>This cosmetic is unavailable.</p>
              : insufficient ? <p>Insufficient {names.coin} · {format(price)} {names.coin}</p>
              : step === 'confirm' ? <>
                <button type="button" className="experience-button" disabled={busy} onClick={() => setStep('item')}>Back</button>
                <button type="button" className="experience-button primary-action" disabled={busy || !canPurchase}
                  onClick={() => void apply(item)}>{busy ? 'Purchasing…' : 'Confirm purchase · ' + format(price) + ' ' + names.coin}</button>
              </> : <button type="button" className="experience-button primary-action"
                onClick={() => signedIn ? setStep('confirm') : void apply(item)} disabled={signedIn && !canPurchase}>
                {signedIn ? 'Buy · ' + format(price) + ' ' + names.coin : 'Sign in to purchase'}
              </button>}
          </div> : !item.placeholder && item.category !== 'bundle' && contexts(item).length > 0 && <div className="cosmetic-dialog-actions">
            {contexts(item).length > 1 && <label>Equip in<select value={context} onChange={event => setContext(event.target.value)}>
              {contexts(item).map(slug => <option key={slug} value={slug}>{gameName(slug)}</option>)}
            </select></label>}
            <button type="button" className="experience-button primary-action" disabled={busy || !context} onClick={() => void apply(item)}>
              {busy ? 'Updating…' : item.equipped.includes(context) ? 'Unequip' : 'Equip'}
            </button>
          </div>}
        </div>
      </div>}
    </dialog>
  </section>;
}

export function WalletExperience({ state, signedIn, onSignIn }: Pick<CollectionProps, 'state' | 'signedIn' | 'onSignIn'>) {
  const { data, names } = state;
  const [refunding, setRefunding] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [refundError, setRefundError] = useState('');

  async function refundExpired(id: string) {
    setRefunding(true);
    setFeedback('');
    setRefundError('');
    try {
      const receipt = await economyRequest<{ status: string }>('network_folded_expire_v1', { p_table: id });
      setFeedback(receipt.status === 'cancelled' ? 'Table buy-in refunded.' : 'Table has already settled.');
      state.reload();
    } catch (error) {
      setRefundError(requestError(error));
    } finally {
      setRefunding(false);
    }
  }
  return <section className="experience">
    <CollectionHeading title={names.coin + ' Wallet'}><a href={routes.account}>Account</a></CollectionHeading>
    {!signedIn ? <button type="button" className="experience-button" onClick={onSignIn}>Sign in</button>
      : state.error ? <p role="alert">{state.error}</p> : !data ? <p role="status">Loading wallet…</p> : <>
        <p className="wallet-amount">{names.symbol} {format(data.balance ?? 0)} <small>Available</small></p>
        {!!data.folded_holds?.length && <div className="wallet-history">
          <h2>FØLDED buy-ins</h2>
          <ul>{data.folded_holds.map(hold => <li key={hold.id}>
            <span><strong>{{ d: 'Ð', a: 'A', o: 'Ø' }[hold.tier]} Tier · {format(hold.amount)} {names.coin}</strong>
              <time dateTime={hold.deadline}>{hold.expired ? 'Expired' : 'Closes ' + new Date(hold.deadline).toLocaleString()}</time>
            </span>
            {hold.expired && <button type="button" disabled={refunding} className="experience-button"
              onClick={() => void refundExpired(hold.id)}>Refund buy-in</button>}
          </li>)}</ul>
        </div>}
        {feedback && <p role="status">{feedback}</p>}
        {refundError && <p role="alert">{refundError}</p>}
        <h2>Transaction history</h2>
        <div className="wallet-history">{data.history?.length ? <ul>{data.history.map(row => <li key={row.id}>
          <span><strong>{row.reason}</strong><time dateTime={row.created_at}>{new Date(row.created_at).toLocaleDateString()}</time></span>
          <b>{row.delta >= 0 ? '+' : '−'}{format(Math.abs(row.delta))} {names.coin}</b>
        </li>)}</ul> : <p>No transactions yet.</p>}</div>
      </>}
    <a className="experience-button" href={routes.account + '/game-purchases'}>Game purchase history <ArrowUpRight size={16} /></a>
  </section>;
}
