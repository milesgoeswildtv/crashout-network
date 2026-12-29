import { createContext, useContext } from 'react';
import { supabase } from './lib';
import type { Finish } from './deoen/services';

export const eventKinds = {
  event: 'Event',
  giveaway: 'Giveaway',
  tournament: 'Tournament',
  playtest: 'Playtest',
  shop_drop: 'Shop drop',
  discount: 'Discount',
  new_game: 'New game',
} as const;

export type NetworkEvent = {
  id: string;
  kind: keyof typeof eventKinds;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  join_url: string | null;
  recap_post_id: string | null;
  cancelled_at: string | null;
};

export type FeedEntry = {
  id: string;
  body: string;
  audience: 'network' | 'friends' | null;
  created_at: string;
  edited_at: string | null;
  clip_path?: string | null;
  mine: boolean;
  author: { username: string; name: string; avatar: string | null; player_id?: string; portrait?: string | null; finish?: Finish };
  reaction_count: number;
  reply_count: number;
  reacted: boolean;
};

export type FeedPage = { items: FeedEntry[]; post: FeedEntry | null; has_more: boolean };
export type Royalty = { clip: FeedEntry | null; post: FeedEntry | null; stat?: { player_name: string; achievement: string; progress: number; game_name: string } | null };
export type Challenge = {
  id: string;
  player_name: string;
  destination_name: string | null;
  destination_slug: string;
  launch_url: string | null;
  message: string;
  incoming: boolean;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  expires_at: string;
};

export function requestError(cause: unknown) {
  if (cause instanceof Error) return cause.message;
  if (cause && typeof cause === 'object' && 'message' in cause && typeof cause.message === 'string') return cause.message;
  return 'The request failed. Try again.';
}

export async function feedRequest<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('The Network is unavailable.');
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    if (error.code === '23514') throw new Error('Check the entered values and try again.');
    throw new Error(error.message);
  }
  return data as T;
}

export const feedThread = (id: string) => '/afterhours/post/' + id;

export function eventTime(event: NetworkEvent) {
  return new Date(event.starts_at).toLocaleString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
}

export const networkEventFields = 'id,kind,title,description,starts_at,ends_at,join_url,recap_post_id,cancelled_at';
export const HangoutContext = createContext<{
  upcoming: NetworkEvent[] | undefined;
  past: NetworkEvent[] | undefined;
  accepted: Set<string>;
  itinerary: NetworkEvent[];
  eventError: string;
  rsvpError: string;
  refresh: () => void;
  setRsvp: (id: string, accept: boolean) => Promise<void>;
  revision: number;
  feedRevision: number;
  refreshFeed: () => void;
  now: number;
  userId?: string;
  signedIn: boolean;
  onSignIn: () => void;
} | null>(null);

export function useHangout() {
  const value = useContext(HangoutContext);
  if (!value) throw new Error('Hangout views require the Network provider.');
  return value;
}
