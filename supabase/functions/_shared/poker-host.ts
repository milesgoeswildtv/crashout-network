import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { HOST_PASS_CURRENCY } from "./poker-host-offer.ts";
export const HOST_PASS_SKU = "poker-permanent-host";
export const NETWORK_ORIGIN = "https://crashout-network.pages.dev";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function networkShopOrigin() {
  const origin = new URL(Deno.env.get("NETWORK_SHOP_ORIGIN") || NETWORK_ORIGIN);
  if (origin.protocol !== "https:" && origin.hostname !== "127.0.0.1" && origin.hostname !== "localhost") {
    throw new Error("Invalid Network shop origin");
  }
  return origin.origin;
}

export function stripeMode() {
  const mode = Deno.env.get("NETWORK_STRIPE_MODE") || "live";
  if (mode !== "test" && mode !== "live") throw new Error("Invalid Network Stripe mode");
  return mode;
}

export function pokerCheckoutReady() {
  const key = Deno.env.get("NETWORK_STRIPE_SECRET_KEY") || "";
  const webhook = Deno.env.get("NETWORK_STRIPE_POKER_WEBHOOK_SECRET") || "";
  return Deno.env.get("NETWORK_POKER_HOST_CHECKOUT_ENABLED") === "true"
    && new RegExp(`^(?:sk|rk)_${stripeMode()}_`).test(key) && webhook.startsWith("whsec_");
}

export function pokerDatabase() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Missing Network database configuration");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type HostOrder = {
  id: string;
  user_id: string;
  status: "pending" | "paid" | "expired" | "refunded";
  checkout_id: string | null;
  amount_cents: number;
};
export type StripeObject = {
  id: string;
  mode?: string;
  status?: string;
  url?: string;
  amount_total?: number;
  amount?: number;
  currency?: string;
  payment_status?: string;
  payment_intent?: string;
  refunded?: boolean;
  metadata?: Record<string, string>;
};

export function hostOrderMetadata(object: StripeObject) {
  const details = object?.metadata;
  if (details?.sku !== HOST_PASS_SKU || !UUID.test(details.order_id) || !UUID.test(details.user_id)) return null;
  return { p_order: details.order_id, p_user: details.user_id };
}

export async function stripeRequest(path: string, form?: URLSearchParams, idempotencyKey?: string): Promise<StripeObject> {
  const key = Deno.env.get("NETWORK_STRIPE_SECRET_KEY");
  if (!key || !new RegExp(`^(?:sk|rk)_${stripeMode()}_`).test(key)) throw new Error("Network Stripe is not configured for this mode");
  const headers = new Headers({ authorization: `Bearer ${key}` });
  if (form) headers.set("content-type", "application/x-www-form-urlencoded");
  if (idempotencyKey) headers.set("idempotency-key", idempotencyKey);
  const result = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: form ? "POST" : "GET", body: form, headers, signal: AbortSignal.timeout(10000)
  });
  if (!result.ok) throw new Error(`Stripe returned ${result.status}`);
  return await result.json();
}

export function checkoutForm(order: HostOrder, origin = NETWORK_ORIGIN) {
  const shop = `${origin}/#shop/poker`;
  const fields = new URLSearchParams({
    mode: "payment",
    "payment_method_types[0]": "card",
    "line_items[0][price_data][currency]": HOST_PASS_CURRENCY,
    "line_items[0][price_data][unit_amount]": String(order.amount_cents),
    "line_items[0][price_data][product_data][name]": "PØker permanent host access",
    "line_items[0][quantity]": "1",
    success_url: `${origin}/?poker_host=checkout#shop/poker`,
    cancel_url: shop
  });
  for (const [name, value] of Object.entries({ sku: HOST_PASS_SKU, order_id: order.id, user_id: order.user_id })) {
    fields.set(`metadata[${name}]`, value);
    fields.set(`payment_intent_data[metadata][${name}]`, value);
  }
  return fields;
}

export async function verifyStripeEvent(body: string, signature: string, secret: string, now = Date.now()) {
  const entries = signature.split(",").map(part => part.trim().split("="));
  const timestamp = entries.find(([name]) => name === "t")?.[1];
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const [name, value] of entries) {
    if (name !== "v1" || !value || !/^[a-f0-9]{64}$/i.test(value)) continue;
    const bytes = Uint8Array.from(value.match(/../g)!, part => Number.parseInt(part, 16));
    if (await crypto.subtle.verify("HMAC", key, bytes, new TextEncoder().encode(`${timestamp}.${body}`))) return true;
  }
  return false;
}
