import { lazy, Suspense, useState, type CSSProperties } from 'react';
import { ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, Check, Rotate3D } from 'lucide-react';
import { format, type Item } from '../../NetworkEconomy';
import { routes } from '../../navigation';
import { allItems, collectionLoadout, itemById, type Loadout, type Slot } from '../domain';
import { approvedCollections, bodyId, collections, completeOffer, fashion, labels, readyParts, shopArt,
  type LaunchCollection } from './data';
import './launch-exchange.css';

const FittingRoom = lazy(() => import('./LaunchFittingRoom'));
export const launchReview = import.meta.env.VITE_DEOEN_LAUNCH_REVIEW === 'true';

function atmosphere(collection: LaunchCollection) {
  return { '--launch-accent': collection.accent, '--launch-surface': collection.surface } as CSSProperties;
}

type Props = { inventory: Item[]; stash: Item[]; inspect: (item: Item) => void; coin: string; department?: boolean };

export default function LaunchExchange({ inventory, stash, inspect, coin, department }: Props) {
  const available = collections.filter(set => set.tier === 'Ð'
    ? !launchReview && !!completeOffer(set, inventory)
    : launchReview || approvedCollections.has(set.id));
  const query = new URLSearchParams(window.location.search);
  const initial = available.find(set => set.id === query.get('show')) ?? available[0];
  const [selected, setSelected] = useState(initial?.id ?? '');
  const [kind, setKind] = useState<'sets' | 'pieces'>('sets');
  const [activeRoom, setActiveRoom] = useState(false);
  const [mix, setMix] = useState<Loadout | undefined>();
  const featured = available.find(set => set.id === selected) ?? available[0];
  if (!featured) return null;

  const pricing = fashion[featured.tier];
  const owned = new Set(stash.map(bodyId).filter(Boolean));
  const ownedCount = featured.pieces.filter(piece => owned.has(piece.id)).length;
  const complete = completeOffer(featured, inventory);
  const amount = complete?.price ?? (launchReview ? pricing.set : null);
  const canInspect = featured.pieces.every(piece => readyParts.has(piece.id) && itemById.has(piece.id));

  function select(collection: LaunchCollection) {
    setSelected(collection.id);
    setActiveRoom(false);
    setMix(undefined);
    const next = new URL(window.location.href);
    next.searchParams.set('show', collection.id);
    window.history.replaceState(window.history.state, '', next);
  }

  function startRoom() {
    setMix(collectionLoadout(featured.id, allItems, false));
    setActiveRoom(true);
  }

  return <section className="launch-exchange" aria-label="DeØen Exchange">
    {launchReview && <div className="launch-review-label" role="status">Staging review · {readyParts.size} of 45 runtime pieces available</div>}
    <header className="launch-masthead">
      <div>
        <a href={routes.shop} aria-label="The Exchange storefront">CRASHØUT NETWØRK</a>
        <h1>THE EXCHANGE<span aria-hidden="true">.</span></h1>
      </div>
      {!launchReview && <a href={department ? routes.shop : routes.shop + '/games'}>{department ? 'Storefront' : 'Game shops'} <ArrowUpRight size={15} /></a>}
    </header>
    <div className="launch-feature" key={featured.id} style={atmosphere(featured)}>
      <div className="launch-feature-photo">
        <img src={shopArt(featured.id)} alt={featured.name + ' collection'} fetchPriority="high" />
      </div>
      <div className="launch-dust" aria-hidden="true" />
      <div className="launch-feature-content">
        <span className="launch-kicker">DeØen Fashion / {featured.tier} Tier</span>
        <h2>{featured.name}</h2>
        <p>{featured.description}</p>
        <div className="launch-feature-prices">
          {amount !== null && <strong>{format(amount)} {coin}</strong>}
          {launchReview && <span>Complete set · Save {format(pricing.savings)} {coin}</span>}
          {!launchReview && complete && (ownedCount === 5 ? <span>Complete set owned</span> :
            ownedCount ? <span>{ownedCount} of 5 owned · Completion price</span> :
            <span>Complete set · Save {format(pricing.savings)} {coin}</span>)}
        </div>
        <div className="launch-actions">
          <a href="#launch-inspect" className="launch-primary">Inspect collection <ArrowDownRight size={18} /></a>
          {canInspect && <button type="button" onClick={startRoom}><Rotate3D size={17} /> View in 3D</button>}
        </div>
      </div>
      <nav className="launch-carousel" aria-label="Featured collection">
        <button type="button" aria-label="Previous collection" onClick={() =>
          select(available[(available.indexOf(featured) + available.length - 1) % available.length])}><ArrowLeft size={19} /></button>
        <span>{String(available.indexOf(featured) + 1).padStart(2, '0')} / {String(available.length).padStart(2, '0')}</span>
        <button type="button" aria-label="Next collection" onClick={() =>
          select(available[(available.indexOf(featured) + 1) % available.length])}><ArrowRight size={19} /></button>
      </nav>
    </div>

    <section className="launch-collection" id="launch-inspect" style={atmosphere(featured)} aria-labelledby="launch-inspection-title">
      <div className="launch-section-heading">
        <div><span className="launch-kicker">Collection inspection</span><h2 id="launch-inspection-title">{featured.name}</h2></div>
        <div className="launch-inspection-actions">
          {canInspect ? <button type="button" onClick={() => activeRoom ? setActiveRoom(false) : startRoom()}>
            <Rotate3D size={17} />{activeRoom ? 'Close 3D' : 'Open 3D fitting room'}
          </button> : launchReview && <small>3D preview pending asset validation</small>}
          {complete && !launchReview && <button className="launch-primary" onClick={() => inspect(complete)}>
            {ownedCount === 5 ? 'View owned set' : 'View set offer'} <ArrowUpRight size={17} />
          </button>}
        </div>
      </div>
      {activeRoom && mix && canInspect && <div className="launch-fitting">
        <Suspense fallback={<p role="status">Loading the fitting room…</p>}><FittingRoom parts={mix} /></Suspense>
        <div className="launch-mix" aria-label="Mix compatible cosmetics">
          <button onClick={() => setMix(collectionLoadout(featured.id, allItems, false))}>Restore complete set</button>
          {featured.pieces.map(piece => {
            const variants = available.flatMap(set => set.pieces).filter(other =>
              other.slot === piece.slot && readyParts.has(other.id) && itemById.has(other.id));
            return <label key={piece.id}>{labels[piece.slot as Slot]}
              <select value={mix[piece.slot]} onChange={event => setMix({ ...mix, [piece.slot]: event.target.value })}>
                {variants.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </label>;
          })}
        </div>
      </div>}
      <div className="launch-part-row">{featured.pieces.map(piece => {
        const offer = inventory.find(item => bodyId(item) === piece.id);
        const price = launchReview ? pricing.piece : offer?.price;
        return <article key={piece.id} className="launch-part">
          <img src={launchReview ? shopArt(piece.id) : offer?.preview ?? shopArt(piece.id)} alt={piece.name} loading="lazy" decoding="async" />
          <div><small>{labels[piece.slot as Slot]}</small><h3>{piece.name}</h3>
            <p>{owned.has(piece.id) ? <><Check size={13} /> Owned</> : price != null ? format(price) + ' ' + coin : 'Unavailable'}</p>
          </div>
          {offer && !launchReview && <button type="button" aria-label={'Inspect ' + piece.name} onClick={() => inspect(offer)}><ArrowUpRight size={19} /></button>}
        </article>;
      })}</div>
      {(launchReview || complete) && <p className="launch-terms">Five individual pieces {format(pricing.separately)} {coin} · Complete set {format(pricing.set)} {coin} · 20% savings</p>}
      {canInspect && <a className="launch-workshop" href={routes.degen + '?set=' + encodeURIComponent(featured.id)}>
        Try the set in Workshop <ArrowUpRight size={16} />
      </a>}
    </section>

    <section className="launch-browse" aria-labelledby="launch-browse-title">
      <div className="launch-section-heading"><h2 id="launch-browse-title">Shop DeØen</h2>
        <div className="launch-filter" role="group" aria-label="Browse by product">
          <button type="button" aria-pressed={kind === 'sets'} onClick={() => setKind('sets')}>Complete sets</button>
          <button type="button" aria-pressed={kind === 'pieces'} onClick={() => setKind('pieces')}>Individual pieces</button>
        </div>
      </div>
      {kind === 'sets' ? <div className="launch-cards">{available.map(set => <a className="launch-card" key={set.id}
        aria-current={set.id === featured.id ? 'true' : undefined} href="#launch-inspect" onClick={() => select(set)} style={atmosphere(set)}>
        <img src={shopArt(set.id, true)} alt="" decoding="async" loading="lazy" />
        <div><span>{set.tier} Tier · {set.pieces.every(piece => owned.has(piece.id)) ? 'Owned' : 'Complete set'}</span><h3>{set.name}</h3></div>
        <ArrowUpRight size={21} />
      </a>)}</div> : <div className="launch-piece-grid">{available.flatMap(set => set.pieces.map(piece => {
        const offer = inventory.find(item => bodyId(item) === piece.id);
        return <article className="launch-part" key={piece.id} style={atmosphere(set)}>
          <img src={launchReview ? shopArt(piece.id) : offer?.preview ?? shopArt(piece.id)} alt={piece.name} decoding="async" loading="lazy" />
          <div><small>{set.name} · {labels[piece.slot as Slot]}</small><h3>{piece.name}</h3>
            <p>{owned.has(piece.id) ? 'Owned' : launchReview ? format(fashion[set.tier].piece) + ' ' + coin :
              offer?.price != null ? format(offer.price) + ' ' + coin : 'Unavailable'}</p></div>
          {offer && !launchReview && <button type="button" aria-label={'Inspect ' + piece.name} onClick={() => inspect(offer)}><ArrowUpRight size={19} /></button>}
        </article>;
      }))}</div>}
    </section>
  </section>;
}
