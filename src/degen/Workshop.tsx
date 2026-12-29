import { avatarCopy, avatarName } from './brand';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, Box, Check, ChevronRight, Crosshair, Footprints, Hand,
  Layers3, LockKeyhole, Minus, Plus, RotateCcw, Save, ScanFace, Shirt, Shuffle, Sparkles, X,
} from 'lucide-react';
import { economyRequest, type EconomyState, type Item } from '../NetworkEconomy';
import { requestError } from '../hangout';
import { useMotion } from '../motion/Motion';
import { routes } from '../navigation';
import { allItems, collectionLoadout, collections, equipKey, itemById, itemFromModelPath, items, randomize, slots, starter, tryEquip,
  type Cosmetic, type Loadout, type Pose, type Slot } from './domain';
import type { ViewportActions } from './Viewport';
import DegenPortrait from './Portrait';
import './workshop.css';

const Viewport = lazy(() => import('./Viewport'));
const icons = { head: ScanFace, arms: Hand, torso: Shirt, legs: Layers3, feet: Footprints };
type Saved = { slot: number; name: string; items: Loadout; active: boolean; revision: number };
type Account = { loadouts: Saved[] };
const collectionSlug = (id: string) => 'degen-' + id;

const loadedOrStarter = (parts: Loadout) => ({ ...starter, ...parts });

function linkedPreview(search: string | undefined, base: Loadout) {
  const query = new URLSearchParams(search);
  const related = itemById.get(query.get('item') ?? '');
  const collection = collections.find(entry => entry.id === query.get('set'));
  if (collection) return { collection: collection.id, parts: collectionLoadout(collection.id, allItems) };
  if (!related) return;
  const host = related.kind === 'accessory'
    ? items.find(part => part.collection === related.collection && part.slot === related.slot && part.kind === 'primary')
    : undefined;
  const equipped = host ? tryEquip(base, host).parts : base;
  return { item: related, parts: tryEquip(equipped, related).parts };
}

export default function Workshop({ signedIn, economy, search, onSignIn }: {
  signedIn: boolean; search?: string; economy: EconomyState; onSignIn: () => void;
}) {
  const motion = useMotion();
  const view = useRef<ViewportActions>(null);
  const purchaseDialog = useRef<HTMLDialogElement>(null);
  const purchaseRequest = useRef('');
  const partsHeading = useRef<HTMLHeadingElement>(null);
  const [slot, setSlot] = useState<Slot>(() => linkedPreview(search, starter)?.item?.slot ?? 'head');
  const [kind, setKind] = useState<Cosmetic['kind']>(() => linkedPreview(search, starter)?.item?.kind ?? 'primary');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [parts, setParts] = useState<Loadout>(starter);
  const [tryOn, setTryOn] = useState<{ item?: Cosmetic; collection?: string; parts: Loadout } | undefined>(() => linkedPreview(search, starter));
  const [pose, setPose] = useState<Pose>('idle');
  const [saved, setSaved] = useState<Saved[]>([]);
  const [preset, setPreset] = useState(1);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(!signedIn);
  const [offer, setOffer] = useState<Item>();

  const owned = useMemo(() => new Set((economy.data?.stash ?? []).flatMap(row => {
    const item = row.placeholder ? undefined : itemFromModelPath(row.asset);
    return item ? [item.id] : [];
  })), [economy.data?.stash]);
  const catalog = economy.data?.catalog ?? [];
  const findOffer = (item: Cosmetic) => catalog.find(row => itemFromModelPath(row.asset)?.id === item.id);
  const findSetOffer = (id: string) => catalog.find(row => row.category === 'bundle' &&
    row.collection_id === collectionSlug(id) && row.preview?.split('/').at(-1) === id + '.webp');
  const available = signedIn ? owned : allItems;
  const displayed = tryOn?.parts ?? parts;
  const head = itemById.get(displayed.head);
  const set = collections.find(collection => collection.id === head?.collection) ?? collections[0];
  const choices = items.filter(item => item.slot === slot && item.kind === kind && (!ownedOnly || owned.has(item.id)));
  const matchedSet = collections.find(collection => {
    const base = collectionLoadout(collection.id, allItems, false);
    return slots.every(slot => base[slot] && base[slot] === displayed[slot]);
  });
  const displayedIds = Object.values(displayed);
  const poster = matchedSet && (displayedIds.length === slots.length ? matchedSet.basePoster :
    displayedIds.length === matchedSet.setItems.length && displayedIds.every(id => matchedSet.setItems.includes(id))
      ? matchedSet.poster : undefined);
  const starterOwned = items.filter(item => item.unlock === 'starter').every(item => owned.has(item.id));

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    void economyRequest<Account>('network_degen_loadouts_v1').then(data => {
      if (!active) return;
      setReady(true);
      setSaved(data.loadouts);
      const current = data.loadouts.find(item => item.active);
      if (current) {
        setParts(loadedOrStarter(current.items));
        setTryOn(linkedPreview(search, loadedOrStarter(current.items)));
        setPreset(current.slot);
        setName(current.name);
      }
    }).catch(cause => { if (active) setError(avatarCopy(requestError(cause))); });
    return () => { active = false; };
  }, [search, signedIn]);

  function message(text = '', problem = '') {
    setNotice(text);
    setError(problem);
  }
  function selectItem(item: Cosmetic) {
    const result = tryEquip(parts, item);
    if (result.error) { message('', result.error); return; }
    if (signedIn && !owned.has(item.id)) {
      setTryOn({ item, parts: result.parts });
      message();
      return;
    }
    setTryOn(undefined);
    setParts(result.parts);
    message(result.removed?.length ? 'Removed ' + result.removed.join(', ') + ' for fit.' : item.name + (signedIn ? ' equipped.' : ' fitted.'));
  }
  function selectSet(id: string) {
    const selection = collectionLoadout(id, available);
    if (slots.every(part => selection[part])) {
      setParts(selection);
      setTryOn(undefined);
      message('Set equipped.');
    } else {
      setTryOn({ collection: id, parts: collectionLoadout(id, allItems) });
      message();
    }
  }
  function remove(item: Cosmetic) {
    const next = { ...parts };
    delete next[equipKey(item)];
    setTryOn(undefined);
    setParts(next);
    message(item.name + ' removed.');
  }
  function switchLoadout(value: number) {
    const loadout = saved.find(entry => entry.slot === value);
    setPreset(value);
    setName(loadout?.name ?? '');
    setTryOn(undefined);
    if (loadout) setParts(loadedOrStarter(loadout.items));
    message(loadout ? `Loadout selected. Save to make it your active ${avatarName}.` : 'Save your current build to this slot.');
  }
  async function claim() {
    setBusy(true);
    try {
      await economyRequest('network_degen_claim_starter_v1');
      economy.reload();
      setParts(collectionLoadout(collections[0].id, allItems));
      setTryOn(undefined);
      message('Designer Vinyl starter set added to your Vault.');
    } catch (cause) { message('', avatarCopy(requestError(cause))); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!signedIn) { onSignIn(); return; }
    setBusy(true);
    try {
      const data = await economyRequest<Account>('network_degen_save_v1', {
        p_slot: preset, p_name: name.trim() || 'Loadout ' + preset, p_items: parts,
        p_revision: saved.find(entry => entry.slot === preset)?.revision ?? 0,
      });
      setSaved(data.loadouts);
      setName(data.loadouts.find(entry => entry.slot === preset)?.name ?? '');
      message(`Active ${avatarName} saved to your account.`);
    } catch (cause) { message('', avatarCopy(requestError(cause))); }
    finally { setBusy(false); }
  }
  function openOffer(item: Item) {
    message();
    purchaseRequest.current = crypto.randomUUID();
    setOffer(item);
    purchaseDialog.current?.showModal();
  }
  async function buy() {
    if (!offer || offer.price === null || !signedIn) return;
    setBusy(true);
    try {
      await economyRequest('network_purchase_v1', { p_product: offer.id, p_request: purchaseRequest.current, p_quote: offer.price });
      purchaseDialog.current?.close();
      economy.reload();
      message(offer.name + ' added to your Vault.');
    } catch (cause) { message('', avatarCopy(requestError(cause))); }
    finally { setBusy(false); }
  }
  function browse(nextSlot: Slot) {
    setSlot(nextSlot);
    if (matchMedia('(max-width: 760px)').matches) partsHeading.current?.scrollIntoView({ block: 'start' });
  }

  const canSave = !signedIn || ready && economy.data?.enabled && slots.every(part => parts[part]) &&
    Object.values(parts).every(id => owned.has(id));
  const activeOffer = tryOn?.item ? findOffer(tryOn.item) : tryOn?.collection ? findSetOffer(tryOn.collection) : undefined;
  const optionName = (item: Cosmetic) => collections.find(collection => collection.id === item.collection)!.name;

  return <section className="degen-workshop" aria-labelledby="degen-title">
    <header className="degen-heading">
      <div>
        <p className="degen-crumb"><a href={routes.stash}>THE VAULT</a><ChevronRight size={12} /> {avatarName} Workshop</p>
        <h1 id="degen-title" aria-label={avatarName}>De<span>Ø</span>en</h1>
        <p>Build your NetwØrk collectible. Mix parts from any drop.</p>
      </div>
      <a href={routes.shop + '/degen'} className="degen-button degen-exchange">The Exchange <ArrowUpRight size={15} /></a>
    </header>

    <div className="degen-workbench">
      <div className="degen-stage" style={{ '--degen-figure': set.color } as CSSProperties}>
        <div className="degen-grid" aria-hidden="true" />
        <div className="degen-stage-heading">
          <span className="degen-stage-label"><span /> {tryOn ? 'ITEM PREVIEW' : 'FIGURE VIEW'}</span>
          <label className="degen-pose"><span className="degen-sr">Preview animation</span>
            <select value={pose} onChange={event => setPose(event.target.value as Pose)}>
              <option value="idle">Idle</option><option value="still">Still</option>
              <option value="wave">Wave</option><option value="walk">Walk</option>
            </select>
          </label>
        </div>
        <Suspense fallback={<div className="degen-fallback">
          {poster ? <img src={poster} alt="" /> : head && <DegenPortrait head={head.id} decorative />}
        </div>}>
          <Viewport ref={view} parts={displayed} pose={motion?.reduced && pose === 'idle' ? 'still' : pose} poster={poster} />
        </Suspense>
        <div className="degen-stage-id">
          <p>{matchedSet?.name ?? (tryOn?.collection ? set.name : 'Custom build')}</p>
          <h2>{head?.name ?? avatarName}</h2>
        </div>
        <div className="degen-view-controls" aria-label="Figure controls">
          <button aria-label="Rotate left" title="Rotate left" onClick={() => view.current?.orbit(-Math.PI / 6)}><ArrowLeft size={16} /></button>
          <button aria-label="Rotate right" title="Rotate right" onClick={() => view.current?.orbit(Math.PI / 6)}><ArrowRight size={16} /></button>
          <button aria-label="Zoom out" title="Zoom out" onClick={() => view.current?.zoom(1.16)}><Minus size={16} /></button>
          <button aria-label="Zoom in" title="Zoom in" onClick={() => view.current?.zoom(.86)}><Plus size={16} /></button>
          <button aria-label="Reset camera" title="Reset camera" onClick={() => view.current?.reset()}><RotateCcw size={15} /></button>
        </div>
        <p className="degen-orbit-hint"><Crosshair size={12} /> Drag to rotate · Scroll to zoom</p>
        {tryOn && <div className="degen-preview-actions">
          {activeOffer?.price != null && activeOffer.eligible && <button className="degen-button degen-primary"
            onClick={() => signedIn ? openOffer(activeOffer) : onSignIn()}>Acquire · {activeOffer.price.toLocaleString()} {economy.names.coin}</button>}
          {activeOffer && !activeOffer.eligible && <span>Ownership requirement missing</span>}
          {!activeOffer && <span>{tryOn.item?.unlock === 'starter' ? 'Included in the starter set' : 'Preview only'}</span>}
          <button className="degen-button" onClick={() => setTryOn(undefined)}><X size={15} /> End preview</button>
        </div>}
      </div>

      <div className="degen-loadout">
        <div className="degen-loadout-head"><h2>Loadout</h2><Box size={20} aria-hidden="true" /></div>
        <div className="degen-switch" aria-label="Equipment type">
          <button aria-pressed={kind === 'primary'} onClick={() => setKind('primary')}>Body parts</button>
          <button aria-pressed={kind === 'accessory'} onClick={() => setKind('accessory')}>Accessories</button>
        </div>
        <div className="degen-slots" aria-label={kind === 'primary' ? 'Body slots' : 'Accessory regions'}>
          {slots.map(value => {
            const Icon = icons[value];
            const equipped = Object.values(parts).map(id => itemById.get(id)).filter(
              (item): item is Cosmetic => item?.slot === value && item.kind === kind);
            const item = equipped[0];
            return <div key={value} className="degen-slot-line">
              <button aria-pressed={slot === value} className="degen-slot" onClick={() => browse(value)}>
                <span className="degen-slot-icon">{item ? <img src={item.preview} alt="" /> : <Icon size={20} />}</span>
                <span><small>{value}</small><strong>{item ? item.name + (equipped.length > 1 ? ' +' + (equipped.length - 1) : '') : 'Empty'}</strong></span>
                <ChevronRight className="degen-slot-arrow" size={16} />
              </button>
              {kind === 'accessory' && equipped.map(extra => <button key={extra.id} className="degen-remove" aria-label={'Remove ' + extra.name}
                onClick={() => remove(extra)}><X size={15} /></button>)}
            </div>;
          })}
        </div>
        <div className="degen-loadout-footer">
          {signedIn && <div className="degen-presets">
            <label><span className="degen-sr">Saved loadout</span><select value={preset} onChange={event => switchLoadout(Number(event.target.value))}>
              {[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{saved.find(entry => entry.slot === value)?.name ?? 'Slot ' + value}</option>)}
            </select></label>
            <input aria-label="Loadout name" maxLength={32} placeholder="Loadout name" value={name} onChange={event => setName(event.target.value)} />
          </div>}
          <div className="degen-loadout-actions">
            <button className="degen-button" disabled={signedIn && !owned.size} onClick={() => {
              setTryOn(undefined);
              setParts(randomize(available, parts));
              message('Build randomized.');
            }}><Shuffle size={16} /> Randomize</button>
            {signedIn && !starterOwned && ready && economy.data?.enabled
              ? <button className="degen-button degen-primary" disabled={busy} onClick={() => void claim()}><Plus size={16} /> Claim starter</button>
              : <button className="degen-button degen-primary" disabled={busy || !canSave || !!tryOn}
                onClick={() => void save()}><Save size={16} /> {signedIn ? 'Save loadout' : 'Sign in to save'}</button>}
          </div>
        </div>
      </div>
    </div>
    <div className="degen-feedback" aria-live="polite">
      {error ? <p className="degen-error">{error}</p> : notice ? <p><Check size={14} /> {notice}</p> :
        <p>{signedIn ? `Save your build to make it your active ${avatarName}.` : 'Guest preview · Sign in to claim your starter set and save builds.'}</p>}
    </div>

    <section className="degen-parts" aria-labelledby="degen-parts-heading">
      <div className="degen-section-heading">
        <div>
          <p className="degen-kicker"><Layers3 size={13} /> PARTS LIBRARY</p>
          <h2 id="degen-parts-heading" ref={partsHeading}>{slot} {kind === 'primary' ? 'parts' : 'accessories'}</h2>
        </div>
        <div className="degen-switch" aria-label="Parts library filter">
          <button aria-pressed={!ownedOnly} onClick={() => setOwnedOnly(false)}>All items</button>
          <button aria-pressed={ownedOnly} onClick={() => setOwnedOnly(true)}>Owned</button>
        </div>
      </div>
      {choices.length ? <div className="degen-cards">
        {choices.map(item => {
          const equipped = parts[equipKey(item)] === item.id;
          const rarity = (economy.data?.stash ?? []).find(row => itemFromModelPath(row.asset)?.id === item.id)?.rarity_name ?? findOffer(item)?.rarity_name ??
            (item.rarity === 'common' ? 'CØMMØN' : item.rarity.toUpperCase());
          const previewing = tryOn?.item?.id === item.id;
          const collection = collections.find(entry => entry.id === item.collection)!;
          return <button key={item.id} className="degen-card" aria-pressed={equipped || previewing}
            style={{ '--degen-item': collection.color } as CSSProperties} onClick={() => selectItem(item)}>
            <div className="degen-card-art">
              <img src={item.preview} alt="" loading="lazy" decoding="async" />
              <span>{avatarCopy(rarity)}</span>
              <i>{equipped ? <Check size={14} /> : signedIn && !owned.has(item.id) ? <LockKeyhole size={13} /> : <ArrowDownRight size={15} />}</i>
            </div>
            <div className="degen-card-copy"><span>{optionName(item)}</span><strong>{item.name}</strong></div>
          </button>;
        })}
      </div> : <p className="degen-empty">{signedIn ? 'No owned items in this category yet.' : 'Sign in to browse your owned cosmetics.'}</p>}
    </section>

    <section className="degen-collections" aria-labelledby="degen-collections-heading">
      <div className="degen-section-heading">
        <div><p className="degen-kicker"><Sparkles size={13} /> {avatarName} drops</p><h2 id="degen-collections-heading">Complete sets</h2></div>
      </div>
      <div className="degen-cards">{collections.map(collection => {
        const hasSet = slots.every(part => collectionLoadout(collection.id, available)[part]);
        return <article key={collection.id} className="degen-set" style={{ '--degen-item': collection.color } as CSSProperties}>
          <img src={collection.poster} alt="" loading="lazy" decoding="async" />
          <div><h3>{collection.name}</h3><p>{collection.description}</p>
            <button className="degen-button" onClick={() => selectSet(collection.id)}>{hasSet ? 'Equip set' : 'Preview set'} <ArrowUpRight size={14} /></button>
          </div>
        </article>;
      })}</div>
    </section>

    <dialog ref={purchaseDialog} className="degen-dialog" aria-labelledby="degen-purchase-title"
      onClose={() => setOffer(undefined)} onCancel={event => { if (busy) event.preventDefault(); }}>
      {offer && <>
        <h2 id="degen-purchase-title">Confirm purchase</h2>
        <p>{offer.name} · {offer.price?.toLocaleString()} {economy.names.coin}</p>
        {error && <p className="degen-error" role="alert">{error}</p>}
        {economy.data?.balance !== undefined && offer.price !== null && economy.data.balance < offer.price && <p>Insufficient {economy.names.coin}.</p>}
        <div className="degen-loadout-actions">
          <button className="degen-button" disabled={busy} onClick={() => purchaseDialog.current?.close()}>Cancel</button>
          <button className="degen-button degen-primary" disabled={busy || offer.price === null ||
            (economy.data?.balance ?? 0) < offer.price} onClick={() => void buy()}>Confirm purchase</button>
        </div>
      </>}
    </dialog>
  </section>;
}
