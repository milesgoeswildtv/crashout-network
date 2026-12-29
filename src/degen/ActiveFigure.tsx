import { createContext, lazy, Suspense, useContext, useEffect, useState, type ReactNode } from 'react';
import { economyRequest } from '../NetworkEconomy';
import { loadoutPresentation, starter, type Loadout } from './domain';
import DegenPortrait from './Portrait';
import './workshop.css';

const Viewport = lazy(() => import('./Viewport'));
type Figure = { items: Loadout; active: boolean };
const ActiveFigure = createContext<{ parts?: Loadout; error?: boolean; saved: () => void }>({ saved: () => {} });

export function FigureProvider({ children }: { children: ReactNode }) {
  const [parts, setParts] = useState<Loadout>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    setError(false);
    void economyRequest<{ loadouts: Figure[] }>('network_degen_loadouts_v1').then(account => {
      if (live) setParts({ ...starter, ...account.loadouts.find(row => row.active)?.items });
    }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [revision]);
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  return <ActiveFigure.Provider value={{ parts, error, saved: () => setRevision(value => value + 1) }}>
    {children}
  </ActiveFigure.Provider>;
}

export const useActiveFigure = () => useContext(ActiveFigure);

export function FigureBadge() {
  const { parts } = useActiveFigure();
  return parts ? <DegenPortrait head={parts.head} decorative /> : null;
}

export function HomeFigure() {
  const { parts, error, saved } = useActiveFigure();
  return <div className="member-figure degen-stage" role="group" aria-label="Your Workshop figure">
    {error && <p role="status">Your saved DeØen could not be loaded. <button onClick={saved}>Retry</button></p>}
    {parts && <Suspense fallback={<DegenPortrait head={parts.head} decorative />}>
      <Viewport parts={parts} pose="still" poster={loadoutPresentation(parts).poster} />
    </Suspense>}
  </div>;
}
