import { expect as baseExpect, test, type Page } from '@playwright/test';
import { localSql, seedNetworkSession } from './helpers/networkSession';
import { catalogFixture } from './helpers/gameCatalog';

const expect = baseExpect.configure({ timeout: 20_000 });

let previousEconomy: boolean;

test.beforeAll(() => {
  previousEconomy = localSql('select enabled from network_economy.settings').toString().includes('\n t\n');
  localSql('update network_economy.settings set enabled=true;');
});

test.afterAll(() => {
  localSql(`update network_economy.settings set enabled=${previousEconomy};`);
});

async function readAccount(page: Page) {
  return page.evaluate(async ({ url, key }) => {
    const { access_token } = JSON.parse(localStorage.getItem('sb-127-auth-token')!);
    const call = async (name: string, args = {}) => {
      const response = await fetch(url + '/rest/v1/rpc/' + name, {
        method: 'POST',
        headers: { apikey: key!, Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      });
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    };
    const [tour, workshop, companion, economy] = await Promise.all([
      call('network_onboarding_v1'), call('network_degen_loadouts_v1'), call('deoen_state_v1'),
      call('network_member_economy_v1'),
    ]);
    return { tour, workshop, companion, balance: economy.balance, stash: economy.stash.map((item: { id: string }) => item.id).sort() };
  }, { url: process.env.VITE_SUPABASE_URL, key: process.env.VITE_SUPABASE_ANON_KEY });
}

test.use({ launchOptions: {
  executablePath: process.env.ASSET08_CHROMIUM,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
} });

test('new member adopts once, resumes in a fresh session and releases the same equipped DeØen', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const userId = await seedNetworkSession(page, 'Onboarding QA', undefined, true);
  const calls: string[] = [];
  page.on('request', request => { if (request.url().includes('/rpc/')) calls.push(request.url().split('/').at(-1)!); });
  await page.route('**/rest/v1/network_destination_catalog_v1*', route => route.fulfill({ json: catalogFixture }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/station/manifest.json', route => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' },
    json: { version: 1, defaultPlaylist: 'crashout-network', tracks: [],
      playlists: [{ id: 'crashout-network', title: 'CrashØut NetwØrk', tracks: [] }] },
  }));
  await page.goto('/home', { waitUntil: 'domcontentloaded' });
  const invitation = page.getByRole('dialog', { name: 'WELCØME, FUCKER.' });
  await expect(invitation).toContainText('Well, network_');
  await invitation.getByRole('button', { name: 'FUCK YEAH. LET’S GO.' }).click();
  const tour = page.getByRole('complementary', { name: 'Guided tour' });
  await expect(page).toHaveURL(/\/degen$/);
  const balanceBefore = await page.locator('.app-header .economy-balance').getAttribute('aria-label');
  const next = tour.getByRole('button', { name: 'Next', exact: true });
  await expect(next).toBeDisabled();
  await expect(page.getByRole('navigation', { name: 'Starter sets' }).locator('button[aria-pressed]')).toHaveCount(3);
  await page.getByRole('button', { name: 'PAVEMENT PØSSUM', exact: true }).click();
  await expect(page.locator('.originals-art canvas')).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Choose this set' }).click();
  await page.getByRole('dialog', { name: 'Choose PAVEMENT PØSSUM?' }).getByRole('button', { name: 'Claim and equip' }).click();
  await expect(tour).toContainText('I’m your equipped DeØen.');
  const resident = page.locator('.resident-range');
  await expect(resident).toHaveAttribute('data-companion-phase', 'guided');
  const canvas = await resident.locator('canvas').elementHandle();
  const adopted = await readAccount(page);
  expect(adopted.workshop.starterOriginals.selected).toBe('pavement-possum');
  expect(adopted.workshop.loadouts.find((entry: { active: boolean }) => entry.active).slot).toBe(6);
  expect(adopted.companion.progress.level).toBe(1);

  await next.press('Enter');
  await expect(tour.getByRole('heading')).toHaveText('The WØrkshop');
  await next.press('Enter');
  await expect(tour.getByRole('heading')).toHaveText('Bad DecisiØns');
  await page.getByRole('button', { name: 'Interact with your DeØen' }).click();
  await page.getByRole('button', { name: 'BAD DECISIØNS', exact: true }).click();
  const adventure = page.getByRole('dialog', { name: 'BAD DECISIØNS' });
  await expect(adventure.getByText('Level 1', { exact: true })).toBeVisible();
  await adventure.getByRole('button', { name: 'Close DeØen panel' }).click();
  await next.press('Enter');
  await expect(tour).toContainText('shared account currency');
  await next.press('Enter');
  await expect(page).toHaveURL(/\/exchange$/);
  await expect(resident.locator('canvas')).toHaveAttribute('data-emote', 'the-double');
  expect(await resident.locator('canvas').evaluate((node, original) => node === original, canvas)).toBe(true);
  await tour.getByRole('button', { name: 'Back', exact: true }).press('Enter');
  await expect(tour.getByRole('heading')).toHaveText('CØin');
  await next.press('Enter');
  await expect(tour.getByRole('heading')).toHaveText('The Exchange');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const second = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    const mobile = await second.newPage();
    await seedNetworkSession(mobile, 'Onboarding QA', userId);
    await mobile.goto('/home', { waitUntil: 'domcontentloaded' });
    await expect(mobile).toHaveURL(/\/exchange$/);
    await expect(mobile.getByRole('dialog', { name: 'WELCØME, FUCKER.' })).toHaveCount(0);
    const mobileTour = mobile.getByRole('complementary', { name: 'Guided tour' });
    await expect(mobile.locator('.resident-range')).toHaveAttribute('data-companion-phase', 'guided');
    await expect(mobile.locator('.resident')).toHaveAttribute('data-pose', 'still');
    await mobileTour.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(mobile).toHaveURL(/\/exchange\/all$/);
    await mobileTour.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(mobile).toHaveURL(/\/afterhours$/);
    await expect(mobile.getByRole('textbox', { name: 'Write a post' })).toBeVisible();
    await mobileTour.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(mobileTour.getByRole('heading')).toHaveText('Find your people');
  } finally {
    await second.close();
  }

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/afterhours$/);
  await expect(tour.getByRole('heading')).toHaveText('Find your people');
  await next.press('Enter');
  await expect(page).toHaveURL(/\/games$/);
  await expect(page.locator('.the-o-lineup')).toContainText('Playtest');
  await expect(page.locator('.the-o-lineup')).toContainText('Coming soon');
  await next.press('Enter');
  await expect(page).toHaveURL(/\/radio$/);
  await expect(page.getByText(/Off air/)).toBeVisible();
  await next.press('Enter');
  await expect(page).toHaveURL(/\/home$/);
  await expect(tour).toContainText('MAKE YOURSELF AT FUCKING HOME.');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const closingCanvas = await resident.locator('canvas').elementHandle();
  await tour.getByRole('button', { name: 'LET ME LOOSE.' }).press('Enter');
  await expect(tour).toHaveCount(0);
  await expect(resident).toHaveAttribute('data-companion-phase', 'roaming');
  expect(await resident.locator('canvas').evaluate((node, original) => node === original, closingCanvas)).toBe(true);
  await expect(page.locator('.app-header .economy-balance')).toHaveAttribute('aria-label', balanceBefore!);

  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Replay the guided tour' }).click();
  await expect(tour).toContainText('I’m your equipped DeØen.');
  await expect(page.getByRole('navigation', { name: 'Starter sets' })).toHaveCount(0);
  await tour.getByRole('button', { name: 'Skip tour' }).click();
  await expect(tour).toHaveCount(0);
  const final = await readAccount(page);
  expect(final.tour.completedAt).toBeTruthy();
  expect(final.balance).toBe(adopted.balance);
  expect(final.stash).toEqual(adopted.stash);
  expect(final.workshop).toEqual(adopted.workshop);
  expect(final.companion.id).toBe(adopted.companion.id);
  expect(calls.filter(call => /choose_original|purchase|publish|reaction|send_v1/.test(call))).toEqual(['network_degen_choose_original_v2']);
});

test('declining on mobile keeps ordinary adoption available and returning accounts bypass the welcome', async ({ page }) => {
  test.setTimeout(65_000);
  await seedNetworkSession(page, 'Decline QA', undefined, true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/home', { waitUntil: 'domcontentloaded' });
  const invitation = page.getByRole('dialog', { name: 'WELCØME, FUCKER.' });
  await expect(invitation).toHaveAttribute('data-still', 'true');
  await invitation.getByRole('button', { name: 'I’LL FIGURE IT OUT.' }).click();
  await page.getByRole('link', { name: 'Add your DeØen' }).click();
  await page.getByRole('button', { name: 'Choose this set' }).click();
  await page.getByRole('button', { name: 'Claim and equip' }).click();
  await expect(page.locator('.resident-range')).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('.resident-range')).toBeVisible();
  await expect(invitation).toHaveCount(0);
});
