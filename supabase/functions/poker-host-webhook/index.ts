import { json } from "../_shared/adapter-auth.ts";
import { hostOrderMetadata, HOST_PASS_AMOUNT, HOST_PASS_CURRENCY, pokerDatabase, stripeMode, verifyStripeEvent, type StripeObject } from "../_shared/poker-host.ts";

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
    if (!object || !meta) return json(200, { ignored: true });

    const expiry = event.type === "checkout.session.expired";
    const checkoutPaid = event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded";
    const refunded = event.type === "charge.refunded" && object.refunded === true;
    if (!expiry && !checkoutPaid && !refunded) return json(200, { ignored: true });

    const amount = refunded ? object.amount : object.amount_total;
    if (amount !== HOST_PASS_AMOUNT || object.currency !== HOST_PASS_CURRENCY) return json(200, { ignored: true });
    if (!refunded && object.mode !== "payment") return json(200, { ignored: true });
    if (checkoutPaid && object.payment_status !== "paid") return json(200, { ignored: true });

    const { error } = await pokerDatabase().rpc("update_poker_host_order", {
      ...meta, p_event: refunded ? "refunded" : expiry ? "expired" : "paid",
      p_checkout: refunded ? null : object.id, p_payment: expiry ? null : (object.payment_intent || null),
    });
    if (error) throw new Error(error.code || "database error");
    return json(200, { received: true });
  } catch (error) {
    console.error("PØker host webhook did not settle", error instanceof Error ? error.message : "unknown error");
    return json(503, { error: "settlement_unavailable" });
  }
});
