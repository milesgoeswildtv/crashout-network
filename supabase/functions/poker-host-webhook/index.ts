import { json } from "../_shared/adapter-auth.ts";
import { hostOrderMetadata, pokerDatabase, stripeMode, verifyStripeEvent, type StripeObject } from "../_shared/poker-host.ts";

import { HOST_PASS_CURRENCY } from "../_shared/poker-host-offer.ts";

Deno.serve(async request => {
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });
  const secret = Deno.env.get("NETWORK_STRIPE_POKER_WEBHOOK_SECRET");
  if (!secret) return json(503, { error: "webhook_unavailable" });
  const signature = request.headers.get("stripe-signature") || "";
  const body = await request.text();
  if (body.length > 256_000) return json(413, { error: "request_too_large" });
  if (!await verifyStripeEvent(body, signature, secret)) return json(400, { error: "invalid_signature" });

  try {
    const event = JSON.parse(body) as { type: string; livemode?: boolean; data?: { object?: StripeObject } };
    if (event.livemode !== (stripeMode() === "live")) return json(400, { error: "wrong_stripe_mode" });
    const object = event.data?.object;
    const meta = object && hostOrderMetadata(object);
    const releaseCheck = object?.metadata?.release_check;
    if (event.type === "checkout.session.expired" && object?.payment_status === "unpaid"
        && releaseCheck && /^poker-release-[0-9a-f-]{36}$/.test(releaseCheck)) {
      console.info("Tournament License Stripe delivery verified", releaseCheck);
    }
    if (!object || !meta) return json(200, { ignored: true });

    const unpaidClosed = event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed";
    const checkoutPaid = event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded";
    const refunded = event.type === "charge.refunded" && object.refunded === true;
    if (!unpaidClosed && !checkoutPaid && !refunded) return json(200, { ignored: true });

    const amount = refunded ? object.amount : object.amount_total;
    if (object.currency !== HOST_PASS_CURRENCY) return json(200, { ignored: true });
    if (!refunded && object.mode !== "payment") return json(200, { ignored: true });
    if (checkoutPaid && object.payment_status !== "paid") return json(200, { ignored: true });
    if (unpaidClosed && object.payment_status !== "unpaid") return json(200, { ignored: true });

    const db = pokerDatabase();
    const order = await db.from("poker_host_orders").select("amount_cents")
      .eq("id", meta.p_order).eq("user_id", meta.p_user).maybeSingle();
    if (order.error) throw new Error(order.error.code || "order lookup failed");
    if (!order.data || amount !== order.data.amount_cents) return json(200, { ignored: true });

    const { error } = await db.rpc("update_poker_host_order", {
      ...meta, p_event: refunded ? "refunded" : unpaidClosed ? "expired" : "paid",
      p_checkout: refunded ? null : object.id, p_payment: unpaidClosed ? null : (object.payment_intent || null),
    });
    if (error) throw new Error(error.code || "database error");
    return json(200, { received: true });
  } catch (error) {
    console.error("PØker host webhook did not settle", error instanceof Error ? error.message : "unknown error");
    return json(503, { error: "settlement_unavailable" });
  }
});
