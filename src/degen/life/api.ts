import { useCallback, useEffect, useState } from 'react';
import { economyRequest } from '../../NetworkEconomy';

export type Progress = { level: number; lifetime_xp: number; current_xp: number; next_xp: number | null };
export type Trip = { id: string; title: string; ready_at: string; phase: 'away' | 'returned' };
export type Companion = {
  id: string; roaming: boolean; personality: string; d2d_notifications: boolean;
  discovery_announcements: boolean; progress: Progress; server_now: string;
  trip: Trip | null; unread: boolean; unlocks: { id: string; kind: string; name: string }[];
};
export type Choice = {
  id: string; title: string; description: string; rarity_name: string; color: string;
  duration_seconds: number; xp: number; coin_min: number; coin_max: number;
  coin_possible: boolean; cosmetic_possible: boolean;
};
export type Offers = { offer_id: string; choices: Choice[]; state: Companion };
export type Report = {
  id: string; title: string; ready_at: string; story: string[]; location: string;
  associates: string[]; coin: number; xp: number; cosmetic: string | null; discovery_id: string | null;
};
export type Journal = {
  entries: Report[];
  totals: { coin: number; cosmetics: number; trips: number };
  delivery_totals: { sent: number; received: number };
  associates: { name: string; visits: number; relationship: string }[];
};
export type Friend = { player_id: string; display_name: string; username: string };
export type Message = Friend & { id: string; body: string; delivered_at: string; read_at: string | null };
export type D2D = { friends: Friend[]; inbox: Message[] };

export const lifeRequest = economyRequest;

export function useCompanion(equipped: boolean) {
  const [state, setState] = useState<Companion>();
  const [error, setError] = useState<unknown>();
  const accept = useCallback((next: Companion) => {
    if (!next?.id || !next.server_now) throw new Error('Invalid DeØen state');
    setState(previous => !previous || next.server_now >= previous.server_now ? next : previous);
    setError(undefined);
  }, []);
  const refresh = useCallback(async () => {
    try {
      accept(await lifeRequest<Companion>('deoen_state_v1'));
    } catch (cause) {
      setError(cause);
    }
  }, [accept]);
  useEffect(() => {
    if (!equipped) return;
    const read = () => { if (!document.hidden) void refresh(); };
    read();
    const timer = window.setInterval(read, 15000);
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [equipped, refresh]);
  useEffect(() => {
    if (state?.trip?.phase !== 'away') return;
    const remaining = Date.parse(state.trip.ready_at) - Date.parse(state.server_now);
    const timer = window.setTimeout(() => { if (!document.hidden) void refresh(); }, Math.max(250, remaining + 250));
    return () => window.clearTimeout(timer);
  }, [state, refresh]);
  return { state, accept, refresh, error };
}

export function duration(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return minutes + ' min';
  return Math.floor(minutes / 60) + ' hr' + (minutes % 60 ? ' ' + minutes % 60 + ' min' : '');
}
