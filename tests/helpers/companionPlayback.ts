import type { Page } from '@playwright/test';
import type { Companion } from '../../src/degen/life/api';

export async function mockCompanionPlayback(page: Page, id: string) {
  let roaming = true;
  await page.route(/\/rpc\/deoen_(state|preferences)_v1$/, route => {
    const request = route.request();
    if (request.url().endsWith('/deoen_preferences_v1')) {
      roaming = request.postDataJSON().p_roaming ?? roaming;
    }
    const state: Companion = {
      id, roaming, personality: 'deadpan', d2d_notifications: true, discovery_announcements: false,
      progress: { level: 1, lifetime_xp: 0, current_xp: 0, next_xp: 80 },
      server_now: new Date().toISOString(), trip: null, unread: false, unlocks: [],
    };
    return route.fulfill({ json: state, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
}
