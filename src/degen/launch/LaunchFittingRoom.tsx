import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Minus, Plus } from 'lucide-react';
import Viewport, { type ViewportActions } from '../Viewport';
import type { Loadout } from '../domain';

export default function LaunchFittingRoom({ parts }: { parts: Loadout }) {
  const controls = useRef<ViewportActions>(null);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return <div className="launch-fitting-viewport">
    <Viewport ref={controls} parts={parts} pose={reducedMotion ? 'still' : 'idle'} />
    <div className="launch-fitting-controls" role="group" aria-label="3D fitting room controls">
      <button type="button" aria-label="Rotate left" onClick={() => controls.current?.orbit(-Math.PI / 4)}><ArrowLeft size={17} /></button>
      <button type="button" aria-label="Rotate right" onClick={() => controls.current?.orbit(Math.PI / 4)}><ArrowRight size={17} /></button>
      <button type="button" aria-label="Zoom in" onClick={() => controls.current?.zoom(.82)}><Plus size={17} /></button>
      <button type="button" aria-label="Zoom out" onClick={() => controls.current?.zoom(1.22)}><Minus size={17} /></button>
    </div>
  </div>;
}
