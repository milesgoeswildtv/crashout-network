import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { economyRequest } from '../NetworkEconomy';
import { loadoutPresentation, starter, type Loadout } from './domain';
import DegenPortrait from './Portrait';
import './workshop.css';

const Viewport = lazy(() => import('./Viewport'));
export type SavedLoadout = { slot: number; name: string; items: Loadout; active: boolean; revision: number };
export type WorkshopAccount = { loadouts: SavedLoadout[] };
type FigureState = {
  account?: WorkshopAccount; parts?: Loadout; error: boolean;
  refresh: () => void; applySaved: (account: WorkshopAccount) => void;
};
const ActiveFigure = createContext<FigureState>({ error: false, refresh() {}, applySaved() {} });

export function FigureProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<WorkshopAccount>();
  const [error, setError] = useState(false);
  const version = useRef(0);
  const refresh = useCallback(() => {
    const request = ++version.current;
    setError(false);
    void economyRequest<WorkshopAccount>('network_degen_loadouts_v1').then(result => {
      if (!Array.isArray(result?.loadouts)) throw new Error('Invalid Workshop account');
      if (request === version.current) setAccount(result);
    }).catch(() => { if (request === version.current) setError(true); });
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => { version.current++; window.removeEventListener('focus', refresh); };
  }, [refresh]);
  const parts = useMemo(() => account && ({ ...starter, ...account.loadouts.find(row => row.active)?.items }), [account]);
  function applySaved(result: WorkshopAccount) {
    version.current++;
    setAccount(result);
    setError(false);
  }
  return <ActiveFigure.Provider value={{ account, parts, error, refresh, applySaved }}>{children}</ActiveFigure.Provider>;
}

export const useActiveFigure = () => useContext(ActiveFigure);

export function FigureBadge() {
  const { parts } = useActiveFigure();
  return parts ? <DegenPortrait head={parts.head} decorative /> : null;
}

export function HomeFigure() {
  const { parts, error, refresh } = useActiveFigure();
  const [interactive, setInteractive] = useState(false);
  const { poster, matchedSet } = parts ? loadoutPresentation(parts) : {};
  const fallback = poster ? <img src={poster} alt={matchedSet?.character + ' Workshop figure'} /> :
    parts ? <DegenPortrait head={parts.head} decorative /> : null;
  return <div className="member-figure degen-stage" role="group" aria-label="Your Workshop figure">
    {error && <p role="status">Your saved DeØen could not be loaded. <button onClick={refresh}>Retry</button></p>}
    {!parts && !error && <p role="status">Loading your DeØen…</p>}
    {parts && (poster && !interactive ? <>
      {fallback}
      <button className="member-figure-control" onClick={() => setInteractive(true)}>View in 3D</button>
    </> : <Suspense fallback={fallback}>
      <Viewport parts={parts} pose="still" poster={poster} />
    </Suspense>)}
  </div>;
}
