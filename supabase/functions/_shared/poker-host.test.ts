import { checkoutForm, hostOrderMetadata, verifyStripeEvent } from './poker-host.ts';

function equal(got: unknown, expected: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(expected)) throw new Error(`Expected ${JSON.stringify(expected)} but received ${JSON.stringify(got)}`);
}

Deno.test('checkout is one fixed USD host pass with Network ownership metadata', () => {
  const order = { id: '2b725ec6-aa90-4df0-8c81-22d7156c69a0', user_id: 'c79e99db-3434-4b7a-b7d7-929c80aa3ac4', status: 'pending' as const, checkout_id: null };
  const form = checkoutForm(order);
  equal(form.get('line_items[0][price_data][unit_amount]'), '2500');
  equal(form.get('line_items[0][price_data][currency]'), 'usd');
  equal(form.get('line_items[0][quantity]'), '1');
  equal(form.get('success_url'), 'https://crashout.games/?poker_host=checkout#shop/poker');
  equal(form.get('cancel_url'), 'https://crashout.games/#shop/poker');
  equal(form.get('payment_intent_data[metadata][user_id]'), order.user_id);
  equal(hostOrderMetadata({ id: 'test', metadata: { sku: 'poker-permanent-host', order_id: order.id, user_id: order.user_id } }),
    { p_order: order.id, p_user: order.user_id });
  equal(hostOrderMetadata({ id: 'test', metadata: { sku: 'another-product', order_id: order.id, user_id: order.user_id } }), null);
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
