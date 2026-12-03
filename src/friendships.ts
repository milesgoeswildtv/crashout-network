import type { SupabaseClient } from '@supabase/supabase-js';

export type PlayerSummary = {
  player_id: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
};

export function readAcceptedFriendships(client: SupabaseClient, userId: string) {
  return client.from('friendships').select('requester,addressee').eq('status', 'accepted')
    .or('requester.eq.' + userId + ',addressee.eq.' + userId);
}

export function friendProfileIds(rows: { requester: string; addressee: string }[], userId: string) {
  return [...new Set(rows.map(row => row.requester === userId ? row.addressee : row.requester))];
}

export function readPlayerSummaries(client: SupabaseClient, ids: string[]) {
  return client.from('profiles').select('id,player_id,username,display_name,avatar_url').in('id', ids);
}
