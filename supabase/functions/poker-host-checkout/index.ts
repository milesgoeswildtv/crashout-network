import { json } from "../_shared/adapter-auth.ts";
import { checkoutForm, configuredHostPrice, hostOrderMetadata, networkShopOrigin, pokerCheckoutReady, pokerDatabase, stripeRequest, type HostOrder } from "../_shared/poker-host.ts";

import { hostOffer, HOST_PASS_AMOUNT, HOST_PASS_CURRENCY } from "../_shared/poker-host-offer.ts";

const shopOrigin = networkShopOrigin();
const cors = {
  "access-control-allow-origin": shopOrigin,
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "vary": "Origin",
};

function reply(status: number, body: Record<string, unknown>) {
  const response = json(status, body);
  for (const [name, value] of Object.entries(cors)) response.headers.set(name, value);
  return response;
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method === "GET") return reply(200, { available: pokerCheckoutReady(), offer: hostOffer });
  if (request.method !== "POST") return reply(405, { error: "method_not_allowed" });
  if (!pokerCheckoutReady()) return reply(503, { error: "checkout_unavailable" });
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return reply(401, { error: "sign_in_required" });

  try {
    const db = pokerDatabase();
    const { data: { user }, error: authError } = await db.auth.getUser(token);
    if (authError || !user) return reply(401, { error: "sign_in_required" });
    const price = await configuredHostPrice();

    for (let attempt = 0; attempt < 2; attempt++) {
      const { data, error } = await db.rpc("prepare_poker_host_order_v3", {
        p_user: user.id, p_amount: HOST_PASS_AMOUNT, p_price: price, p_origin: shopOrigin,
      });
      if (error || !data?.id) throw new Error("Could not prepare host order");
      const order = data as HostOrder;
      if (order.status === "paid") return reply(200, { host_access: true });

      const legacy = order.amount_cents !== HOST_PASS_AMOUNT;
      // Reuse the exact parameters and key for a retry. An order without a known
      // session may already have reached Stripe, including before this release.
      const withinRetryWindow = Date.now() - Date.parse(order.created_at) < 23 * 60 * 60 * 1000;
      if (!order.checkout_id && (legacy || !order.stripe_price_id || !withinRetryWindow)) {
        return reply(200, { pending: true });
      }

      let session = order.checkout_id
        ? await stripeRequest(`checkout/sessions/${encodeURIComponent(order.checkout_id)}`)
        : await stripeRequest("checkout/sessions", checkoutForm(order), `network-poker-host-${order.id}`);
      const meta = hostOrderMetadata(session);
      if (meta?.p_order !== order.id || meta.p_user !== user.id || session.mode !== "payment"
          || session.currency !== HOST_PASS_CURRENCY || session.amount_total !== order.amount_cents) {
        throw new Error("Checkout does not match the host pass");
      }

      if (legacy && session.status === "open") {
        session = await stripeRequest(`checkout/sessions/${encodeURIComponent(session.id)}/expire`, new URLSearchParams());
      }
      const event = session.status === "expired" ? "expired" : "checkout";
      const result = await db.rpc("update_poker_host_order", {
        ...meta, p_event: event, p_checkout: session.id, p_payment: null,
      });
      if (result.error || !result.data?.id) throw new Error("Could not save checkout");
      if (result.data.status === "paid") return reply(200, { host_access: true });
      if (result.data.status === "expired" || result.data.status === "refunded") continue;
      if (legacy || session.status === "complete") return reply(200, { pending: true });
      if (session.status !== "open" || !session.url || new URL(session.url).origin !== "https://checkout.stripe.com") {
        throw new Error("Checkout is unavailable");
      }
      return reply(200, { url: session.url });
    }
    return reply(409, { error: "checkout_state_changed" });
  } catch (error) {
    console.error("PØker host checkout unavailable", error instanceof Error ? error.message : "unknown error");
    return reply(503, { error: "checkout_unavailable" });
  }
});
