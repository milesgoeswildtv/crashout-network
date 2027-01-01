import { avatarCopy, avatarName } from './brand';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, Box, Check, ChevronRight, Crosshair, Footprints, Hand,
  Layers3, LockKeyhole, Minus, Plus, RotateCcw, ScanFace, Shirt, Shuffle, Sparkles, X,
} from 'lucide-react';
import { economyRequest, type EconomyState, type Item } from '../NetworkEconomy';
import { requestError } from '../hangout';
import { useMotion } from '../motion/Motion';
import { routes } from '../navigation';
import { allItems, collectionLoadout, loadoutPresentation, collections, equipKey, itemById, itemFromModelPath, items, randomize, slots, starter, previewFit, tryEquip,
  type Cosmetic, type Loadout, type Pose, type Slot } from './domain';
import type { ViewportActions } from './Viewport';
import { emoteIds, emotes, isEmoteId, type EmoteSelection } from './emotes/library';
import { useActiveFigure, type SavedLoadout, type WorkshopAccount } from './ActiveFigure';
import FigureFallback from './FigureFallback';
import { canChooseOriginal, originalLoadoutSlot } from './originals/catalog';
import './workshop.css';

const Viewport = lazy(() => import('./Viewport'));
const StarterOriginals = lazy(() => import('./originals/StarterOriginals'));
const icons = { head: ScanFace, arms: Hand, torso: Shirt, legs: Layers3, feet: Footprints };
const collectionSlug = (id: string) => 'degen-' + id;

const loadedOrStarter = (parts: Loadout) => ({ ...starter, ...parts });

function linkedPreview(search: string | undefined, base: Loadout) {
  const query = new URLSearchParams(search);
  const related = itemById.get(query.get('item') ?? '');
  const collection = collections.find(entry => entry.setItems.length && entry.id === query.get('set'));
  if (collection) return { collection: collection.id, parts: collectionLoadout(collection.id, allItems) };
  if (!related) return;
  return { item: related, parts: previewFit(base, related).parts };
}

export default function Workshop({ signedIn, economy, search, onSignIn }: {
  signedIn: boolean; search?: string; economy: EconomyState; onSignIn: () => void;
}) {
  const figure = useActiveFigure();
  const initialized = useRef(false);
  const initialParts = figure.parts ?? starter;
  const motion = useMotion();
  const view = useRef<ViewportActions>(null);
  const purchaseDialog = useRef<HTMLDialogElement>(null);
  const purchaseRequest = useRef('');
  const partsHeading = useRef<HTMLHeadingElement>(null);
  const [slot, setSlot] = useState<Slot>(() => linkedPreview(search, initialParts)?.item?.slot ?? 'head');
  const [kind, setKind] = useState<Cosmetic['kind']>(() => linkedPreview(search, initialParts)?.item?.kind ?? 'primary');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [parts, setParts] = useState<Loadout>(initialParts);
  const [tryOn, setTryOn] = useState<{ item?: Cosmetic; collection?: string; parts: Loadout } | undefined>(() => linkedPreview(search, initialParts));
  const [pose, setPose] = useState<Pose>('idle');
  const [emote, setEmote] = useState<EmoteSelection>();
  const [saved, setSaved] = useState<SavedLoadout[]>([]);
  const [preset, setPreset] = useState(1);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [originalsDismissed, setOriginalsDismissed] = useState(false);
  const ready = !signedIn || !!figure.account;
  const [offer, setOffer] = useState<Item>();

  const owned = useMemo(() => new Set((economy.data?.stash ?? []).flatMap(row => {
    const item = row.placeholder ? undefined : itemFromModelPath(row.asset);
    return item ? [item.id] : [];
  })), [economy.data?.stash]);
  const catalog = economy.data?.catalog ?? [];
  const findOffer = (item: Cosmetic) => catalog.find(row => itemFromModelPath(row.asset)?.id === item.id);
  const findSetOffer = (id: string) => catalog.find(row => row.category === 'bundle' &&
    row.collection_id === collectionSlug(id) && row.preview?.split('/').at(-1) === id + '.webp');
  const available = useMemo(() => signedIn ? new Set([...owned, ...items.filter(item => item.unlock === 'starter').map(item => item.id)]) : allItems, [owned, signedIn]);
  const displayed = tryOn?.parts ?? parts;
  const head = itemById.get(displayed.head);
  const set = collections.find(collection => collection.id === head?.collection) ?? collections[0];
  const choices = items.filter(item => item.slot === slot && item.kind === kind && (!ownedOnly || owned.has(item.id)));
  const { poster, matchedSet } = loadoutPresentation(displayed);
  const starterOwned = items.filter(item => item.unlock === 'starter').every(item => owned.has(item.id));
  const originals = figure.account?.starterOriginals;
  const eligibleForOriginal = signedIn && !originals?.selected && canChooseOriginal(originals?.choices);
  const original = saved.find(entry => entry.slot === originalLoadoutSlot);
  const originalSelected = preset === originalLoadoutSlot;
  const matchesOriginal = !!original && Object.keys(parts).length === Object.keys(original.items).length &&
    Object.entries(original.items).every(([key, id]) => parts[key] === id);

  useEffect(() => {
    if (!figure.account || initialized.current) return;
    initialized.current = true;
    setSaved(figure.account.loadouts);
    const current = figure.account.loadouts.find(row => row.active);
    if (current) {
      const equipped = loadedOrStarter(current.items);
      setParts(equipped);
      setTryOn(linkedPreview(search, equipped));
      setPreset(current.slot);
      setName(current.name);
    }
  }, [figure.account, search]);

  function message(text = '', problem = '') {
    setNotice(text);
    setError(problem);
  }
  function selectItem(item: Cosmetic) {
    const result = tryEquip(parts, item);
    if (result.error) { message('', result.error); return; }
    if (signedIn && !available.has(item.id)) {
      setTryOn({ item, parts: result.parts });
      message();
      return;
    }
    setTryOn(undefined);
    setParts(result.parts);
    message(result.removed?.length ? 'Removed ' + result.removed.join(', ') + ' for fit.' : item.name + ' fitted.');
  }
  function selectSet(id: string) {
    const selection = collectionLoadout(id, available);
    if (slots.every(part => selection[part])) {
      setParts(selection);
      setTryOn(undefined);
      message('Set fitted.');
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
    message(loadout ? `Loadout selected. Equip to make it your active ${avatarName}.` : 'Equip your current build in this slot.');
  }
  async function chooseOriginal(id: string) {
    const account = await economyRequest<WorkshopAccount>('network_degen_choose_original_v2', { p_set: id });
    if (!account.starterOriginals?.selected) throw new Error('Could not confirm your Starter Original.');
    setSaved(account.loadouts);
    figure.applySaved(account);
    economy.reload();
    const equipped = account.loadouts.find(row => row.active);
    if (equipped) {
      setParts(loadedOrStarter(equipped.items));
      setPreset(equipped.slot);
      setName(equipped.name);
    }
    setTryOn(undefined);
    message('Your Starter Original is in your Stash.');
  }
  async function save() {
    if (!signedIn) { onSignIn(); return; }
    setBusy(true);
    try {
      if (!originalSelected && !starterOwned) await economyRequest('network_degen_claim_starter_v1');
      const data = originalSelected
        ? await economyRequest<WorkshopAccount>('network_degen_equip_original_v2')
        : await economyRequest<WorkshopAccount>('network_degen_save_v1', {
          p_slot: preset, p_name: name.trim() || 'Loadout ' + preset, p_items: parts,
          p_revision: saved.find(entry => entry.slot === preset)?.revision ?? 0,
        });
      setSaved(data.loadouts);
      figure.applySaved(data);
      if (!originalSelected && !starterOwned) economy.reload();
      setName(data.loadouts.find(entry => entry.slot === preset)?.name ?? '');
      message(`${avatarName} equipped.`);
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

  const canSave = !signedIn || ready && economy.data?.enabled && (!originalSelected || matchesOriginal) && slots.every(part => parts[part]) &&
    Object.values(parts).every(id => available.has(id));
  const activeOffer = tryOn?.item ? findOffer(tryOn.item) : tryOn?.collection ? findSetOffer(tryOn.collection) : undefined;
  const optionName = (item: Cosmetic) => collections.find(collection => collection.id === item.collection)!.name;

  if (eligibleForOriginal && !originalsDismissed && !search) return <Suspense fallback={<p role="status">Loading Starter Originals…</p>}>
    <StarterOriginals choose={chooseOriginal} continueToWorkshop={() => setOriginalsDismissed(true)} />
  </Suspense>;

  return <section className="degen-workshop" aria-labelledby="degen-title">
    <header className="degen-heading">
      <div>
        <p className="degen-crumb"><a href={routes.stash}>THE VAULT</a><ChevronRight size={12} /> {avatarName} Workshop</p>
        <h1 id="degen-title" aria-label={avatarName}>De<span>Ø</span>en</h1>
        <p>Build your NetwØrk collectible. Mix parts from any drop.</p>
      </div>
      <a href={routes.shop + '/degen'} className="degen-button degen-exchange">The Exchange <ArrowUpRight size={15} /></a>
    </header>
    {eligibleForOriginal && (search ? <a href={routes.degen} className="degen-button">Choose your Starter Original <ArrowUpRight size={15} /></a>
      : <button className="degen-button" onClick={() => setOriginalsDismissed(false)}>Choose your Starter Original <ArrowUpRight size={15} /></button>)}

    <div className="degen-workbench">
      <div className="degen-stage" style={{ '--degen-figure': set.color } as CSSProperties}>
        <div className="degen-stage-heading">
          <span className="degen-stage-label"><span /> {tryOn ? 'ITEM PREVIEW' : 'FIGURE VIEW'}</span>
          <div className="degen-animation-controls">
            <label className="degen-pose"><span className="degen-sr">Preview animation</span>
              <select value={emote?.id ?? pose} onChange={event => {
                const value = event.target.value;
                if (isEmoteId(value)) setEmote({ id: value });
                else { setEmote(undefined); setPose(value as Pose); }
              }}>
                <optgroup label="Standard">
                  <option value="idle">Idle</option><option value="still">Still</option>
                  <option value="wave">Wave</option><option value="walk">Walk</option>
                </optgroup>
                {(['Gesture', 'Prop scene'] as const).map(kind => <optgroup key={kind} label={kind === 'Gesture' ? 'Emotes' : 'Prop scenes'}>
                  {emoteIds.filter(id => emotes[id].kind === kind).map(id => <option key={id} value={id}>{emotes[id].label}</option>)}
                </optgroup>)}
              </select>
            </label>
            {emote && !motion?.reduced && <button type="button" className="degen-replay" aria-label="Replay animation" title="Replay animation"
              onClick={() => setEmote({ id: emote.id })}><RotateCcw size={15} /></button>}
          </div>
        </div>
        <Suspense fallback={<div className="degen-fallback">
          <FigureFallback parts={displayed} poster={poster} />
        </div>}>
          {ready && <Viewport ref={view} parts={displayed} pose={motion?.reduced && pose === 'idle' ? 'still' : pose} poster={poster}
            reducedMotion={motion?.reduced} emote={emote} />}
        </Suspense>
        {!ready && <p role="status">{figure.error ? <>Your saved DeØen could not be loaded. <button onClick={figure.refresh}>Retry</button></> : 'Loading your DeØen…'}</p>}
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
              {original && <option value={originalLoadoutSlot}>{original.name} · Original starter</option>}
            </select></label>
            <input aria-label="Loadout name" maxLength={32} placeholder="Loadout name" value={name} readOnly={originalSelected}
              onChange={event => setName(event.target.value)} />
          </div>}
          <div className="degen-loadout-actions">
            <button className="degen-button" disabled={signedIn && !owned.size} onClick={() => {
              setTryOn(undefined);
              setParts(randomize(available, parts));
              message('Build randomized.');
            }}><Shuffle size={16} /> Randomize</button>
            <button className="degen-button degen-primary" disabled={busy || !canSave || !!tryOn}
              onClick={() => void save()}><Check size={16} /> {signedIn ? 'Equip' : 'Sign in to equip'}</button>
          </div>
        </div>
        {originalSelected && !matchesOriginal && <p>Choose a regular save slot to equip this mixed build.</p>}
      </div>
    </div>
    <div className="degen-feedback" aria-live="polite">
      {error ? <p className="degen-error">{error}</p> : notice ? <p><Check size={14} /> {notice}
        {notice === `${avatarName} equipped.` && <a href={routes.home}>Return Home <ArrowUpRight size={13} /></a>}</p> :
        signedIn && economy.error ? <p className="degen-error">Couldn’t load your inventory. <button onClick={economy.reload}>Retry</button></p> :
        signedIn && economy.data?.enabled === false ? <p>The Workshop is in preview mode. Equipping is temporarily paused.</p> :
        <p>{signedIn ? `Equip your build to make it your active ${avatarName}.` : 'Guest preview · Sign in to claim your starter set and save builds.'}</p>}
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
          const rarity = item.tier ? item.tier + ' Tier' : (economy.data?.stash ?? []).find(row => itemFromModelPath(row.asset)?.id === item.id)?.rarity_name ?? findOffer(item)?.rarity_name ??
            (item.rarity === 'common' ? 'CØMMØN' : item.rarity.toUpperCase());
          const previewing = tryOn?.item?.id === item.id;
          const collection = collections.find(entry => entry.id === item.collection)!;
          return <button key={item.id} className="degen-card" aria-pressed={equipped || previewing}
            style={{ '--degen-item': collection.color } as CSSProperties} onClick={() => selectItem(item)}>
            <div className="degen-card-art">
              <img src={item.preview} alt="" loading="lazy" decoding="async" />
              <span>{avatarCopy(rarity)}</span>
              <i>{equipped ? <Check size={14} /> : signedIn && !available.has(item.id) ? <LockKeyhole size={13} /> : <ArrowDownRight size={15} />}</i>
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
      <div className="degen-cards">{collections.filter(collection => collection.setItems.length).map(collection => {
        const hasSet = slots.every(part => collectionLoadout(collection.id, available)[part]);
        return <article key={collection.id} className="degen-set" style={{ '--degen-item': collection.color } as CSSProperties}>
          <img src={collection.poster} alt="" loading="lazy" decoding="async" />
          <div><h3>{collection.name}</h3><p>{collection.description}</p>
            <button className="degen-button" onClick={() => selectSet(collection.id)}>{hasSet ? 'Try on set' : 'Preview set'} <ArrowUpRight size={14} /></button>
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
