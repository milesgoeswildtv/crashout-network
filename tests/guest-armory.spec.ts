import { expect, test } from '@playwright/test';
import { catalogFixture } from './helpers/gameCatalog';

import { seedNetworkSession } from './helpers/networkSession';

test('keeps retired catalog bookmarks resolvable without exposing the former storefront', async ({ page }) => {
  await seedNetworkSession(page, 'Retired catalog QA');
  await page.route('**/rest/v1/network_destination_catalog_v1?**', route => route.fulfill({ json: catalogFixture }));
  await page.goto('/#shop/guest-list');
  await expect(page).toHaveURL(/\/exchange\/guest-list$/);
  await expect(page.getByText('This game department is unavailable.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'SIGNATURE ARMØRY' })).toHaveCount(0);
  await page.goto('/games/guest-list');
  await expect(page.getByText('That game is unavailable.')).toBeVisible();
});
