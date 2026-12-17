import { useEffect, useState } from 'react';
import { ArrowUpRight, Monitor, Smartphone } from 'lucide-react';
import ProfilePresentation from '../ProfilePresentation';
import { economyRequest, type EconomyState, type Item } from '../NetworkEconomy';
import type { Profile } from '../NetworkHub';
import { routes } from '../navigation';
import { requestError } from '../hangout';
import { useDestinationCatalog } from '../useListedGames';
import {
  cosmeticSlots, isProfileSlot, layoutById, layouts, selectMedia, roleForSlot,
  type LayoutProduct, type ProfileSlots, type Showcase, type ShowcaseSelection, type Slot,
} from './definitions';

type SlotChoices = Partial<Record<Slot, string | null>>;
type Setup = { selection: ShowcaseSelection; published: boolean };
type Achievement = { id: string; name: string; awarded_at: string | null; description: string };
const emptySetup: Setup = { selection: {}, published: false };

export function useProfileLayouts() {
  const [products, setProducts] = useState<LayoutProduct[]>([]);
  useEffect(() => {
    let active = true;
    void economyRequest<LayoutProduct[]>('network_profile_layouts_v1')
      .then(data => { if (active && Array.isArray(data)) setProducts(data); })
      .catch(() => { /* The free layout remains available. */ });
    return () => { active = false; };
  }, []);
  return products;
}

const equipped = (items: Item[]) => Object.fromEntries(items.filter(item =>
  isProfileSlot(item.category) && item.equipped.includes('network') && !item.placeholder)
  .map(item => [item.category, item.id])) as SlotChoices;

export default function ProfileStudio({ profile, economy, signedIn, onSignIn }: {
  profile: Profile | null; economy: EconomyState; signedIn: boolean; onSignIn: () => void;
}) {
  const products = useProfileLayouts();
  const { games } = useDestinationCatalog();
  const [saved, setSaved] = useState<Setup>();
  const [draft, setDraft] = useState<Setup>();
  const [patch, setPatch] = useState<SlotChoices>({});
  const [lockedLayout, setLockedLayout] = useState<string | undefined>(() => {
    const key = new URLSearchParams(location.search).get('layout');
    return layouts.some(layout => layout.id === key && key !== 'original') ? key ?? undefined : undefined;
  });
  const [compare, setCompare] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [replay, setReplay] = useState(0);
  const [awards, setAwards] = useState<Achievement[]>([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const stash = economy.data?.stash ?? [];
  const listed = (economy.data?.catalog ?? []).filter(item => !item.placeholder);
  const baseline = equipped(stash);
  const choices = { ...baseline, ...patch };
  const owned = new Set(stash.map(item => item.id));
  const inventory = new Map([...listed, ...stash].map(item => [item.id, item]));
  const resolve = (items: SlotChoices) => Object.fromEntries(Object.entries(items).flatMap(([slot, id]) => {
    const item = id ? inventory.get(id) : undefined;
    return item ? [[slot, item]] : [];
  })) as ProfileSlots;
  const slots = resolve(choices);
  const current = draft ?? saved ?? emptySetup;
  const selectedLayout = layoutById(lockedLayout ?? slots['profile-layout']?.layout_key);
  const selectedProduct = products.find(product => product.key === selectedLayout.id);
  const incompatible = cosmeticSlots.filter(([slot]) => {
    const role = slot === 'banner' ? selectedLayout.artwork : roleForSlot[slot];
    return !!(role && slots[slot] && (slots[slot]?.manifest || slots[slot]?.asset) && !selectMedia(slots[slot], role, selectedLayout, slot));
  });
  const hasUnowned = !!lockedLayout || Object.values(patch).some(id => id && !owned.has(id));
  const altered = Object.keys(patch).length > 0 || !!draft || !!lockedLayout;
  const availableGames = games.filter(game => game.availability !== 'disabled' && game.availability !== 'private');

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    void economyRequest<Setup>('network_profile_setup_v1')
      .then(result => { if (live) setSaved(result); })
      .catch(cause => { if (live) setError(requestError(cause)); });
    void economyRequest<{ achievements: Achievement[] }>('get_network_progress')
      .then(result => { if (live) setAwards((result?.achievements ?? []).filter(item => item.awarded_at)); })
      .catch(() => { /* Other showcase types remain available. */ });
    return () => { live = false; };
  }, [signedIn]);

  useEffect(() => {
    if (!lockedLayout) return;
    const item = stash.find(value => value.layout_key === lockedLayout && !value.placeholder);
    if (item) {
      setLockedLayout(undefined);
      setPatch(previous => ({ ...previous, 'profile-layout': item.id }));
    }
  }, [economy.data, lockedLayout]);

  function pickLayout(key: string) {
    const asset = stash.find(item => item.category === 'profile-layout' && item.layout_key === key);
    setLockedLayout(key !== 'original' && !asset ? key : undefined);
    if (asset || key === 'original') setPatch({ ...patch, 'profile-layout': asset?.id ?? null });
    setStatus('');
  }

  function updateShowcase(key: keyof ShowcaseSelection, value: string | boolean) {
    const selection = { ...current.selection, [key]: value };
    if (!value) delete selection[key];
    setDraft({ ...current, selection });
    setStatus('');
  }

  const rep = economy.data?.rep;
  const cards: Showcase[] = [];
  const game = availableGames.find(item => item.slug === current.selection.game);
  const achievement = awards.find(item => item.id === current.selection.achievement);
  const collectible = stash.find(item => item.id === current.selection.collectible && !item.placeholder);
  if (game) cards.push({ kind: 'game', title: game.name, asset: game.cover_url ?? undefined });
  if (achievement) cards.push({ kind: 'achievement', title: achievement.name, description: achievement.description });
  if (collectible) cards.push({ kind: 'collectible', title: collectible.name, asset: collectible.preview ?? collectible.asset ?? undefined });
  if (current.selection.rep && rep) cards.push({ kind: 'rep', title: 'REP ' + rep.level, description: rep.rank.name });

  async function save() {
    if (!saved || !altered || hasUnowned || busy) return;
    setBusy(true);
    setStatus('');
    setError('');
    try {
      await economyRequest('network_save_profile_v1', { p_slots: patch, p_showcases: current.selection, p_published: current.published });
      setSaved(current);
      setDraft(undefined);
      // Keep the successful preview until the inventory refresh supplies the new equipment.
      setStatus('Profile saved.');
      economy.reload();
    } catch (cause) {
      setError(requestError(cause));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (status && Object.entries(patch).every(([key, value]) => (baseline[key as Slot] ?? null) === value)) {
      setPatch({});
    }
  }, [economy.data, status, patch]);

  function cancel(reset = false) {
    setPatch(reset ? Object.fromEntries(cosmeticSlots.map(([slot]) => [slot, null])) : {});
    setLockedLayout(undefined);
    setDraft(reset ? emptySetup : undefined);
    setStatus('');
    setError('');
  }

  return <section className="profile-workspace">
    <header className="profile-workspace-heading"><h1>Customize profile</h1>
      {profile?.player_id && <a href={routes.players + '/' + profile.player_id}>View my profile</a>}
      <a href={routes.shop + '/profile-layouts'}>Profile Layouts in The Exchange <ArrowUpRight size={15} /></a>
    </header>
    {!signedIn ? <button className="experience-button" onClick={onSignIn}>Sign in to customize</button> : <>
      <div className="profile-toolbar">
        <button type="button" className="experience-button" aria-pressed={!mobile} onClick={() => setMobile(false)}><Monitor size={16} /> Desktop</button>
        <button type="button" className="experience-button" aria-pressed={mobile} onClick={() => setMobile(true)}><Smartphone size={16} /> Mobile</button>
        <button type="button" className="experience-button" aria-pressed={compare} onClick={() => setCompare(!compare)}>Compare saved</button>
        <label><input type="checkbox" checked={reduced} onChange={event => setReduced(event.target.checked)} /> Still preview</label>
        <button type="button" className="experience-button" onClick={() => setReplay(replay + 1)}>Replay effects</button>
      </div>
      <div className="profile-studio-panels">
        <div className="profile-preview-stack">
          <ProfilePresentation profile={profile} slots={slots} rep={rep} layoutId={selectedLayout.id}
            showcases={cards} reduced={reduced} mobile={mobile} replay={replay} />
          {compare && <><h2>Saved layout and cosmetics</h2><ProfilePresentation profile={profile} slots={resolve(baseline)}
            rep={rep} mobile={mobile} reduced={reduced} /></>}
        </div>
        <div className="profile-studio-controls">
          <section aria-labelledby="layout-studio-title">
            <h2 id="layout-studio-title">Layouts</h2>
            <div className="profile-layout-options">{layouts.map(layout => {
              const product = products.find(item => item.key === layout.id);
              const has = layout.id === 'original' || stash.some(item => item.layout_key === layout.id);
              return <button type="button" key={layout.id} onClick={() => pickLayout(layout.id)}
                aria-pressed={selectedLayout.id === layout.id} data-rarity={product?.rarity ?? layout.rarity}>
                <strong>{product?.name ?? layout.name}</strong>
                <small>{layout.id === 'original' ? 'Free' : (product?.rarity_name ?? layout.rarity) + (has ? ' · Owned' : ' · Preview')}</small>
              </button>;
            })}</div>
            <p>{selectedProduct?.description ?? selectedLayout.description} Artwork role: <strong>{selectedLayout.artwork}</strong>.</p>
            {lockedLayout && <p role="status">This layout is a preview. Equip it after acquiring it.</p>}
            {!!incompatible.length && <p role="status">Hidden on this layout: {incompatible.map(([, label]) => label).join(', ')}. Your selections will stay equipped.</p>}
          </section>
          <section aria-labelledby="wardrobe-title"><h2 id="wardrobe-title">Cosmetics</h2>
            <div className="profile-fields">{cosmeticSlots.filter(([slot]) => slot !== 'profile-layout').map(([slot, label]) =>
              <label key={slot}>{label}<select value={choices[slot] ?? ''} disabled={busy}
                onChange={event => { setStatus(''); setPatch({ ...patch, [slot]: event.target.value || null }); }}>
                <option value="">None</option>{[...inventory.values()].filter(item => item.category === slot && !item.placeholder &&
                  (!item.games.length || item.games.includes('network'))).map(item =>
                  <option key={item.id} value={item.id}>{item.name}{owned.has(item.id) ? '' : ' · Preview only'}</option>)}
              </select></label>)}</div>
          </section>
          <section aria-labelledby="showcase-studio-title"><h2 id="showcase-studio-title">Showcases</h2>
            <p>Supported here: {selectedLayout.showcases.join(', ')}. Other selections stay saved.</p>
            <div className="profile-fields">
              <label>Favorite game<select value={current.selection.game ?? ''} onChange={event => updateShowcase('game', event.target.value)}>
                <option value="">None</option>{availableGames.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>
              <label>Achievement<select value={current.selection.achievement ?? ''} onChange={event => updateShowcase('achievement', event.target.value)}>
                <option value="">None</option>{awards.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label>Collectible<select value={current.selection.collectible ?? ''} onChange={event => updateShowcase('collectible', event.target.value)}>
                <option value="">None</option>{stash.filter(item => !item.placeholder).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label><input type="checkbox" checked={!!current.selection.rep} onChange={event => updateShowcase('rep', event.target.checked)} /> Showcase my REP</label>
              <label><input type="checkbox" checked={current.published} onChange={event => { setStatus(''); setDraft({ ...current, published: event.target.checked }); }} /> Share selected showcases</label>
            </div>
          </section>
        </div>
      </div>
      <div className="profile-toolbar">
        <button type="button" className="experience-button primary-action" disabled={busy || !saved || !altered || hasUnowned}
          onClick={() => void save()}>{busy ? 'Saving…' : 'Save profile'}</button>
        <button type="button" className="experience-button" disabled={busy || !altered} onClick={() => cancel()}>Cancel changes</button>
        <button type="button" className="experience-button" disabled={busy} onClick={() => cancel(true)}>Reset preview</button>
        {hasUnowned && <span>Acquire previewed cosmetics before saving.</span>}
        {status && <span role="status">{status}</span>}
        {error && <p role="alert">{error}</p>}
      </div>
    </>}
  </section>;
}
