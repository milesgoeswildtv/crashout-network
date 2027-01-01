import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { economyRequest } from '../NetworkEconomy';
import { loadoutWithFallback, type Loadout } from './domain';
import DegenPortrait from './Portrait';
import './workshop.css';

export type SavedLoadout = { slot: number; name: string; items: Loadout; active: boolean; revision: number };
export type WorkshopAccount = { loadouts: SavedLoadout[]; starterOriginals?: { choices: string[]; selected: string | null } };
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
  const parts = useMemo(() => account && loadoutWithFallback(account.loadouts.find(row => row.active)?.items), [account]);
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
