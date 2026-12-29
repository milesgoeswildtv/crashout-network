import { feedRequest, type FeedEntry, type FeedPage } from '../hangout';

export const finishes = ['flash', 'silver', 'sepia'] as const;
export type Finish = typeof finishes[number];
export type Look = { finish: Finish; status: string; portrait: string | null };
export const starterLook: Look = { finish: 'flash', status: '', portrait: null };

export type Highlight = FeedEntry & { game_slug: string | null; table_code: string | null };
export type ReportReason = 'spam' | 'harassment' | 'other';
export type HomeService = {
  readLook: () => Promise<Look>;
  saveLook: (finish: Finish, status: string) => Promise<Look>;
  readHighlight: (id?: string) => Promise<Highlight | null>;
  readThread: (id?: string) => Promise<FeedPage>;
  send: (body: string, id?: string) => Promise<unknown>;
  block: (playerId: string) => Promise<unknown>;
  report: (id: string, reason: ReportReason, details: string) => Promise<unknown>;
};

export const networkHome: HomeService = {
  readLook: () => feedRequest('read_my_deoen_v1'),
  saveLook: (finish, status) => feedRequest('save_my_deoen_v1', { p_finish: finish, p_status: status }),
  readHighlight: id => feedRequest('read_house_highlight_v1', id ? { p_clip_id: id } : undefined),
  readThread: id => feedRequest('read_network_feed_v1', id ? { p_post_id: id } : undefined),
  send: (body, id) => feedRequest('publish_feed_entry_v1', { p_body: body, p_parent_id: id ?? null }),
  block: playerId => feedRequest('block_player', { target_player_id: playerId }),
  report: (id, reason, details) => feedRequest('report_feed_entry_v1', { p_entry_id: id, p_reason: reason, p_details: details }),
};

export function foldedTableLink(highlight: Highlight, launchUrl?: string | null) {
  if (highlight.game_slug !== 'poker' || !/^[A-Z0-9]{6}$/.test(highlight.table_code ?? '') || !launchUrl) return;
  const url = new URL(launchUrl);
  if (url.origin !== 'https://foldedpoker.com') return;
  url.hash = '/table/' + highlight.table_code;
  return url.href;
}
