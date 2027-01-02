import { checkoutForm, hostOrderMetadata, matchesHostPrice, pokerCheckoutReady, verifyStripeEvent } from './poker-host.ts';

function equal(got: unknown, expected: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(expected)) throw new Error(`Expected ${JSON.stringify(expected)} but received ${JSON.stringify(got)}`);
}

Deno.test('checkout is one fixed USD host pass with Network ownership metadata', () => {
  const order = {
    id: '2b725ec6-aa90-4df0-8c81-22d7156c69a0', user_id: 'c79e99db-3434-4b7a-b7d7-929c80aa3ac4',
    status: 'pending' as const, checkout_id: null, amount_cents: 500, created_at: '2026-12-31T00:00:00Z',
    stripe_price_id: 'price_Test500', stripe_shop_origin: 'https://crashout.games',
  };
  const form = checkoutForm(order);
  equal(form.get('managed_payments[enabled]'), 'false');
  equal(form.get('payment_method_types[0]'), null);
  equal(form.get('line_items[0][price]'), 'price_Test500');
  equal(form.get('success_url'), 'https://crashout.games/exchange/poker?poker_host=checkout');
  equal(form.get('cancel_url'), 'https://crashout.games/exchange/poker');
  equal(form.get('line_items[0][quantity]'), '1');
  equal(form.get('payment_intent_data[metadata][user_id]'), order.user_id);
  equal(hostOrderMetadata({ id: 'test', metadata: { sku: 'poker-permanent-host', order_id: order.id, user_id: order.user_id } }),
    { p_order: order.id, p_user: order.user_id });
  equal(hostOrderMetadata({ id: 'test', metadata: { sku: 'another-product', order_id: order.id, user_id: order.user_id } }), null);
});

Deno.test('checkout accepts only the active $5 USD one-time Price in the configured Stripe mode', () => {
  const price = { id: 'price_Test500', active: true, type: 'one_time', unit_amount: 500, currency: 'usd', livemode: false };
  equal(matchesHostPrice(price, price.id, 'test'), true);
  equal(matchesHostPrice(price, price.id, 'live'), false);
  equal(matchesHostPrice(price, 'price_other', 'test'), false);
  for (const mismatch of [{ unit_amount: 2500 }, { currency: 'eur' }, { type: 'recurring' }, { active: false }]) {
    equal(matchesHostPrice({ ...price, ...mismatch }, price.id, 'test'), false);
  }
});

Deno.test('temporary Stripe sandbox credentials are accepted only in dedicated staging', () => {
  const settings = {
    SUPABASE_URL: 'https://ehoiimqjovoecqjgpksl.supabase.co',
    NETWORK_STRIPE_MODE: 'test',
    NETWORK_POKER_HOST_CHECKOUT_ENABLED: 'true',
    NETWORK_STRIPE_POKER_PRICE_ID: 'price_Test500',
    NETWORK_STRIPE_POKER_WEBHOOK_SECRET: 'whsec_fixture',
    NETWORK_STRIPE_SECRET_KEY: 'rkcs_test_fixture',
  };
  const previous = Object.keys(settings).map(name => [name, Deno.env.get(name)] as const);
  try {
    for (const [name, value] of Object.entries(settings)) Deno.env.set(name, value);
    equal(pokerCheckoutReady(), true);
    Deno.env.set('NETWORK_STRIPE_SECRET_KEY', 'sk_live_fixture');
    equal(pokerCheckoutReady(), false);
    Deno.env.set('NETWORK_STRIPE_SECRET_KEY', 'rkcs_test_fixture');
    Deno.env.set('SUPABASE_URL', 'https://qcmfnkuyinhfdxnuvneb.supabase.co');
    equal(pokerCheckoutReady(), false);
    Deno.env.set('NETWORK_STRIPE_MODE', 'live');
    equal(pokerCheckoutReady(), false);
    Deno.env.set('NETWORK_STRIPE_SECRET_KEY', 'rk_live_fixture');
    equal(pokerCheckoutReady(), true);
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
    }
  }
});

Deno.test('Stripe HMAC verification accepts only signed fresh event bodies', async () => {
  const body = '{"id":"evt_test"}', secret = 'local-fixture', time = 1796628000;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode(`${time}.${body}`));
  const signature = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  const header = `t=${time},v1=${'0'.repeat(64)},v1=${signature}`;
  equal(await verifyStripeEvent(body, header, secret, time * 1000), true);
  equal(await verifyStripeEvent(body + ' ', header, secret, time * 1000), false);
  equal(await verifyStripeEvent(body, header, secret, time * 1000 + 301000), false);
});
