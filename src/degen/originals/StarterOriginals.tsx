import { lazy, Suspense, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Box, Check, RotateCcw, RotateCw } from 'lucide-react';
import { useMotion } from '../../motion/Motion';
import { requestError } from '../../hangout';
import type { Loadout, Pose } from '../domain';
import type { ViewportActions } from '../Viewport';
import { hasOriginalModels, originalCollections } from './catalog';
import './originals.css';

const Viewport = lazy(() => import('../Viewport'));

export default function StarterOriginals({ review = false, reviewArt, choose, continueToWorkshop, startIn3D = false }: {
  reviewArt?: Readonly<Record<string, string>>;
  review?: boolean; startIn3D?: boolean; choose?: (id: string) => Promise<void>; continueToWorkshop?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [interactive, setInteractive] = useState(startIn3D);
  const reduced = useMotion()?.reduced;
  const [pose, setPose] = useState<Pose>('still');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const confirmation = useRef<HTMLDialogElement>(null);
  const view = useRef<ViewportActions>(null);
  const collection = originalCollections[index];
  const modelReady = hasOriginalModels(collection);
  const parts: Loadout = Object.fromEntries(collection.pieces.map(piece => [piece.slot, piece.id]));
  const art = (id: string, kind: 'hero' | 'card') => {
    const file = id + '-' + kind + '.webp';
    return (review && reviewArt?.[file]) || (review ? '/__starter-originals__/' : '/art/deoen-originals/') + file;
  };

  function select(next: number) {
    setIndex((next + originalCollections.length) % originalCollections.length);
    setPose('still');
    setError('');
  }

  function confirm() {
    setError('');
    setConfirming(true);
    confirmation.current?.showModal();
  }

  async function claim() {
    if (!choose || review || !modelReady || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await choose(collection.id);
      confirmation.current?.close();
    } catch (cause) {
      setError(requestError(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <section className="originals" aria-labelledby="originals-title"
    style={{ '--original-accent': collection.accent } as CSSProperties}>
    <header className="originals-heading">
      <div>
        <p>DeØen · Ð Tier / Starter Originals</p>
        <h1 id="originals-title">Choose your Original</h1>
      </div>
      {continueToWorkshop && <button className="originals-quiet" onClick={continueToWorkshop}>
        Continue to Workshop <ArrowUpRight size={15} />
      </button>}
    </header>

    <div className="originals-feature">
      <div className="originals-art">
        {interactive && modelReady
          ? <Suspense fallback={<img src={art(collection.id, 'hero')} alt={collection.name} />}>
            <Viewport ref={view} parts={parts} pose={reduced ? 'still' : pose} poster={art(collection.id, 'hero')} />
          </Suspense>
          : <img key={collection.id} src={art(collection.id, 'hero')} alt={collection.name + ' outfit'}
            fetchPriority="high" />}
        {modelReady && <button className="originals-view" type="button" aria-pressed={interactive}
          onClick={() => setInteractive(value => !value)}><Box size={15} /> {interactive ? 'View outfit photo' : 'View in 3D'}</button>}
        {!modelReady && review && <span className="originals-preview-label">Reference art</span>}
        {interactive && modelReady && <div className="originals-view-tools" aria-label="3D controls">
          <button onClick={() => view.current?.orbit(-Math.PI / 4)} aria-label="Rotate left"><RotateCcw size={16} /></button>
          <button onClick={() => view.current?.orbit(Math.PI / 4)} aria-label="Rotate right"><RotateCw size={16} /></button>
          <label>
            <span className="originals-sr">Preview pose</span>
            <select value={pose} onChange={event => setPose(event.target.value as Pose)}>
              <option value="still">Neutral</option><option value="idle">Idle</option><option value="walk">Walk</option>
              <option value="wave">Wave</option><option value="sit">Sit</option><option value="smoke">Smoke</option>
              <option value="dice">Dice</option>
            </select>
          </label>
        </div>}
      </div>
      <div className="originals-detail" aria-live="polite">
        <h2>{collection.name}</h2>
        <p>{collection.description}</p>
        <dl className="originals-pieces" aria-label="Included cosmetics">
          {collection.pieces.map(piece => <div key={piece.id}><dt>{piece.slot}</dt><dd>{piece.name}</dd></div>)}
        </dl>
        <div className="originals-offer">
          <div><strong>0 CØIN</strong><span>One starter set per account</span></div>
          <button className="originals-claim" type="button" onClick={confirm} disabled={review || !choose || !modelReady}>
            Choose this set <ArrowRight size={16} />
          </button>
        </div>
        {review && <p className="originals-review" role="status">Review preview. 3D and claims require verified runtime assets.</p>}
      </div>
    </div>

    <nav className="originals-picker" aria-label="Starter sets">
      <button aria-label="Previous set" className="originals-arrow" onClick={() => select(index - 1)}><ArrowLeft size={18} /></button>
      <div className="originals-cards">
        {originalCollections.map((option, position) => <button aria-pressed={position === index} key={option.id}
          onClick={() => select(position)} style={{ '--card-accent': option.accent } as CSSProperties}>
          <img src={art(option.id, 'card')} alt="" decoding="async" />
          <span>{option.name}</span>
        </button>)}
      </div>
      <button aria-label="Next set" className="originals-arrow" onClick={() => select(index + 1)}><ArrowRight size={18} /></button>
    </nav>

    <dialog ref={confirmation} className="originals-dialog" aria-labelledby="originals-confirm-title"
      onCancel={event => { if (busy) event.preventDefault(); }}>
      {confirming && <>
        <h2 id="originals-confirm-title">Choose {collection.name}?</h2>
        <p>All five pieces go into your Stash for 0 CØIN. Your starter choice is permanent. The set equips immediately, and your previous outfits stay saved.</p>
        {error && <p role="alert" className="originals-error">{error}</p>}
        <div>
          <button className="originals-quiet" disabled={busy} onClick={() => confirmation.current?.close()}>Cancel</button>
          <button className="originals-claim" disabled={busy} onClick={() => void claim()}>
            {busy ? 'Claiming…' : 'Claim and equip'} <Check size={16} />
          </button>
        </div>
      </>}
    </dialog>
  </section>;
}
