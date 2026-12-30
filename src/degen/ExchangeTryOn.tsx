import { lazy, Suspense, useMemo, useRef } from 'react';
import { ArrowLeft, ArrowRight, Minus, Plus } from 'lucide-react';
import type { Item } from '../NetworkEconomy';
import { useActiveFigure } from './ActiveFigure';
import { allItems, collectionLoadout, collections, itemById, itemFromModelPath, loadoutPresentation, previewFit, starter } from './domain';
import FigureFallback from './FigureFallback';
import type { ViewportActions } from './Viewport';

const Viewport = lazy(() => import('./Viewport'));

export function offerSet(item: Item) {
  if (item.category !== 'bundle') return undefined;
  return collections.find(set => 'degen-' + set.id === item.collection_id && set.setItems.length);
}

export function offerTier(item: Item) {
  if (!item.collection_id?.startsWith('degen-')) return;
  if (item.category !== 'bundle') return itemFromModelPath(item.asset)?.tier;
  const set = offerSet(item);
  const tier = set && itemById.get(set.setItems[0])?.tier;
  return tier && set?.setItems.every(id => itemById.get(id)?.tier === tier) ? tier : undefined;
}

export function canPreviewFigure(item: Item) {
  return !!(offerSet(item) || itemFromModelPath(item.asset));
}

export default function ExchangeTryOn({ item }: { item: Item }) {
  const { parts } = useActiveFigure();
  const controls = useRef<ViewportActions>(null);
  const set = offerSet(item);
  const part = itemFromModelPath(item.asset);
  const preview = useMemo(() => {
    if (set) return { parts: collectionLoadout(set.id, allItems), host: undefined, error: undefined };
    return part ? previewFit(parts ?? starter, part) : undefined;
  }, [parts, set, part]);
  if (!preview || preview.error) return <p role="status">{preview?.error ?? '3D preview unavailable.'}</p>;
  const poster = loadoutPresentation(preview.parts).poster;
  return <div className="exchange-tryon">
    <div className="exchange-tryon-stage">
      <Suspense fallback={<FigureFallback parts={preview.parts} poster={poster} />}>
        <Viewport key={item.id} ref={controls} parts={preview.parts} pose="still" poster={poster} />
      </Suspense>
    </div>
    <div className="preview-switch" role="group" aria-label="3D preview controls">
      <button type="button" aria-label="Rotate left" onClick={() => controls.current?.orbit(-Math.PI / 4)}><ArrowLeft size={17}/></button>
      <button type="button" aria-label="Rotate right" onClick={() => controls.current?.orbit(Math.PI / 4)}><ArrowRight size={17}/></button>
      <button type="button" aria-label="Zoom in" onClick={() => controls.current?.zoom(.8)}><Plus size={17}/></button>
      <button type="button" aria-label="Zoom out" onClick={() => controls.current?.zoom(1.25)}><Minus size={17}/></button>
    </div>
    {preview.host && <p role="status">Shown on {preview.host.name}. This accessory needs a matching {preview.host.slot}.</p>}
    {set && <details><summary>Included pieces ({set.setItems.length})</summary>
      <ul>{set.setItems.map(id => <li key={id}>{itemById.get(id)?.name}</li>)}</ul></details>}
  </div>;
}
