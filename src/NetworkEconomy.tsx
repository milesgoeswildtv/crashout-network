import { avatarCopy } from './degen/brand';
import type { Manifest, ProfileSlots, Showcase } from './profile/definitions';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { supabase } from './lib';
import { requestError } from './hangout';
import { routes } from './navigation';
import './economy.css';

export const economyChanged = 'crashout:economy-changed';

export const economyNames = {
  coin: 'CØIN', xp: 'XP', rep: 'REP', missions: 'OBJECTIVES', ranks: 'REP RANKS',
  street: 'LEGACY', stash: 'THE VAULT', market: 'THE EXCHANGE', symbol: 'Ø',
};

type Names = typeof economyNames;
type Rep = { xp: number; level: number; floor: number; next: number | null; rank: { name: string; color: string; icon: string } };
type RankTier = Rep['rank'] & { from: number; to: number };
export type Milestone = { level: number; id: string; name: string; placeholder: boolean; status?: string; preview?: string | null };
export type RepCatalog = { ranks: RankTier[]; milestones: Milestone[] };
type Reward = { id: string; name: string; rarity: string; color: string };
export type Mission = {
  id: string | null; name: string; description: string; category: string; game: string | null;
  target: number; count: number; coin: number; xp: number; expires_at: string | null; status: string; queue_slot?: number | null; rewards: Reward[];
};
export type Item = {
  id: string; name: string; description: string; category: string; rarity: string; rarity_name: string;
  color: string; price: number | null; asset: string | null; preview: string | null; placeholder: boolean;
  featured: boolean; created_at: string; acquired_at: string | null; source: string; collection_name: string | null; collection_id?: string | null;
  games: string[]; equipped: string[]; eligible: boolean; layout_key?: string | null; manifest?: Manifest | null;
};
type ProfileCosmetics = {
  rep: { level: number; rank: Rep['rank'] } | null;
  items: ProfileSlots; showcases?: Showcase[];
};

export type { ProfileCosmetics };

export type Economy = {
  enabled: boolean; names: Names; catalog: Item[]; stash?: Item[]; rep?: Rep; balance?: number; unclaimed?: number;
  missions?: Mission[]; daily_reset?: string; mission_next_at?: string; mission_queue?: boolean; weekly_reset?: string; server_now?: string; reroll?: boolean;
  folded_holds?: { id: string; tier: 'd' | 'a' | 'o'; amount: number; deadline: string; expired: boolean }[];
  milestones?: Milestone[]; rep_catalog?: RepCatalog;
  history?: { id: string; delta: number; reason: string; source: string; created_at: string }[];
};

export async function economyRequest<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('NetwØrk services are unavailable.');
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

export function economySchemaMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'PGRST202';
}

export function useNetworkEconomy(userId?: string) {
  const [result, setResult] = useState<{ key: string; data?: Economy; error?: string }>();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  const key = userId || 'guest';
  useEffect(() => {
    let live = true;
    let latest = 0;
    const read = () => {
      if (document.hidden) return;
      const request = ++latest;
      void economyRequest<Economy>(userId ? 'network_member_economy_v1' : 'network_economy_config_v1')
        .then(data => { if (live && request === latest) setResult({ key, data }); })
        .catch(cause => {
          if (!live || request !== latest) return;
          setResult(economySchemaMissing(cause)
            ? { key, data: { enabled: false, names: economyNames, catalog: [] } }
            : { key, error: requestError(cause) });
        });
    };
    read();
    const timer = userId ? window.setInterval(read, 60000) : undefined;
    window.addEventListener('focus', read);
    window.addEventListener(economyChanged, read);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', read);
      window.removeEventListener(economyChanged, read);
    };
  }, [key, revision, userId]);
  const own = result?.key === key ? result : undefined;
  return { ...own, names: { ...economyNames, ...own?.data?.names, missions: economyNames.missions, rep: economyNames.rep, street: economyNames.street, stash: economyNames.stash, market: economyNames.market }, reload };
}
export type EconomyState = ReturnType<typeof useNetworkEconomy>;

export const format = (n: number) => n.toLocaleString();
export const title = (s: string) => avatarCopy(s.replace(/[-_]/g, ' ').replace(/^./, char => char.toUpperCase()));
export const styleColor = (color: string) => ({ '--economy-accent': color }) as CSSProperties;

export function EconomyBalance({ state }: { state: EconomyState }) {
  const { data, names } = state;
  const balance = data?.enabled ? data.balance : undefined;
  const previous = useRef<number>();
  const changed = previous.current !== undefined && balance !== previous.current;
  useEffect(() => { previous.current = balance; }, [balance]);
  if (balance === undefined) return null;
  return <a href={routes.account + '/wallet'} className="economy-balance" aria-label={format(balance) + ' ' + names.coin}>
    <span aria-hidden="true">{names.symbol}</span><b key={balance} data-balance-changed={changed || undefined}>{format(balance)}</b>
  </a>;
}

export function equippedAvatar(state: EconomyState) {
  if (!state.data?.enabled) return undefined;
  return state.data.stash?.find(item => item.category === 'avatar' && item.equipped.includes('network'))?.asset ?? undefined;
}
