import { expect, test, type Page } from '@playwright/test';
import { seedNetworkSession } from './helpers/networkSession';

async function mockHostStore(page: Page) {
  const api = process.env.VITE_SUPABASE_URL;
  if (!api || new URL(api).hostname !== '127.0.0.1') throw new Error('Use a local Supabase URL for the checkout fixture.');
  let paid = false;
  let checkouts = 0;
  const createdAt = new Date().toISOString();
  const user = { id: '2b725ec6-aa90-4df0-8c81-22d7156c69a0', aud: 'authenticated', user_metadata: {}, app_metadata: {}, created_at: createdAt };
  await page.addInitScript(({ user, host }) => {
    if (location.hostname !== '127.0.0.1') return;
    localStorage.setItem('sb-' + host.split('.')[0] + '-auth-token', JSON.stringify({
      access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 1800, expires_in: 1800, user,
    }));
  }, { user, host: new URL(api).hostname });
  await page.route(api + '/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/functions/v1/poker-host-checkout') {
      if (route.request().method() === 'POST') {
        checkouts++;
        return route.fulfill({ json: { url: 'https://checkout.stripe.com/c/pay/cs_test_fixture' } });
      }
      return route.fulfill({ json: { available: true, offer: { amount: 500, currency: 'usd' } } });
    }
    if (path === '/rest/v1/rpc/my_poker_host_access') return route.fulfill({ json: paid });
    if (path === '/rest/v1/rpc/network_member_economy_v1') return route.fulfill({ json: { enabled: true, balance: 2000, catalog: [] } });
    if (path === '/auth/v1/user') return route.fulfill({ json: user });
    if (path === '/rest/v1/network_destination_catalog_v1') {
      return route.fulfill({ json: [{
        slug: 'poker', game_key: 'poker', name: 'FØLDED', category: 'Cards', description: 'Hold’em',
        availability: 'available', exchange_visible: true, featured: true,
      }] });
    }
    return route.fulfill({ json: [] });
  });
  return { markPaid: () => { paid = true; }, checkoutCount: () => checkouts };
}

test('the Network Shop deep link shows the one-time USD FØLDED Host pass', async ({ page }) => {
  await page.goto('/#shop/poker');
  await expect(page.getByRole('heading', { name: 'Sign in to CRASHØUT' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tournament License' })).toHaveCount(0);
  await seedNetworkSession(page, 'Host pass QA');
  await page.route('**/functions/v1/poker-host-checkout', route => route.fulfill({ json: { available: false } }));
  await page.goto('/exchange/poker');
  const pass = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Tournament License' }) });
  await expect(pass).toBeVisible();
  await expect(pass).toContainText('$5');
  await expect(pass).toContainText('USD');
  await expect(pass).toContainText('Joining a tournament requires no host license.');
  await expect(pass).toContainText('Host checkout is temporarily unavailable.');
  await expect(pass.getByRole('spinbutton')).toHaveCount(0);
  await expect(pass.getByRole('button', { name: 'Add to cart' })).toHaveCount(0);
});

test('the FØLDED section lists six skins without offering purchases or wallet spending', async ({ page }) => {
  await seedNetworkSession(page, 'Skins QA');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#shop/poker');
  await expect(page).toHaveURL(/\/exchange\/poker$/);
  await expect(page.getByRole('heading', { name: /^FØLDED$/ })).toBeVisible();
  const catalog = page.getByRole('region', { name: 'FØLDED skins' });
  await expect(catalog.getByRole('heading', { level: 3 })).toHaveText([
    'Default', 'Neon', 'Satanic', 'Baddie', 'Royalty', 'Junkie',
  ]);
  await expect(catalog.getByText('Included', { exact: true })).toHaveCount(1);
  await expect(catalog.getByText('Coming soon', { exact: true })).toHaveCount(5);
  await expect(catalog).toContainText('Purchases and in-game currency unlocks');
  await expect(catalog.getByRole('button')).toHaveCount(0);
  await expect(catalog.getByRole('spinbutton')).toHaveCount(0);
  for (const image of await catalog.locator('img').all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(512);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

for (const width of [320, 1440]) {
  test(`the cart preserves cancellation and waits for the paid entitlement at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 844 });
    const { markPaid, checkoutCount } = await mockHostStore(page);
    await page.route('https://checkout.stripe.com/c/pay/cs_test_fixture', route => route.fulfill({
      contentType: 'text/html',
      body: `<a href="${baseURL}/exchange/poker">Cancel payment</a>
             <a href="${baseURL}/exchange/poker?poker_host=checkout">Finish payment</a>`,
    }));
    await page.goto('/exchange/poker');
    const cartButton = page.getByRole('button', { name: 'Cart, 1 item' });
    const add = page.getByRole('button', { name: 'Add to cart' });
    const cart = page.getByRole('dialog', { name: 'Cart' });
    await add.click();
    expect(checkoutCount()).toBe(0);
    await cartButton.click();
    await expect(cart).toContainText('$5.00 USD');
    await expect(cart.getByText('Tournament License')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.keyboard.press('Escape');
    await expect(cartButton).toBeFocused();
    await cartButton.click();
    await cart.getByRole('button', { name: 'Remove license' }).click();
    await expect(cart).toContainText('Your cart is empty.');
    await cart.getByRole('button', { name: 'Close cart' }).click();
    await add.click();
    await cartButton.click();
    await cart.getByRole('button', { name: 'Checkout with Stripe' }).click();
    await page.getByRole('link', { name: 'Cancel payment' }).click();
    await expect(page).toHaveURL(/\/exchange\/poker$/);
    await cartButton.click();
    await cart.getByRole('button', { name: 'Checkout with Stripe' }).click();
    expect(checkoutCount()).toBe(2);
    await page.getByRole('link', { name: 'Finish payment' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Waiting for payment confirmation.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open FØLDED' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Return to cart' }).click();
    await expect(page).toHaveURL(/\/exchange\/poker$/);
    await cartButton.click();
    await expect(cart.getByRole('button', { name: 'Checkout with Stripe' })).toBeEnabled();
    await page.goto('/exchange/poker?poker_host=checkout');
    await expect(page.getByRole('status').filter({ hasText: 'Waiting for payment confirmation.' })).toBeVisible();
    markPaid();
    await page.getByRole('button', { name: 'Check payment status' }).click();
    await expect(page.getByRole('link', { name: 'Open FØLDED' })).toHaveAttribute('href', 'https://foldedpoker.com/#/tournaments');
    await expect(page).toHaveURL(/\/exchange\/poker$/);
    await expect(cartButton).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Cart', exact: true })).toBeVisible();
  });
}
