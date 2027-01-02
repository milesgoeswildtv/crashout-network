import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { HOST_PASS_AMOUNT, HOST_PASS_CURRENCY } from "./poker-host-offer.ts";
export const HOST_PASS_SKU = "poker-permanent-host";
export const NETWORK_ORIGIN = "https://crashout.games";
const STAGING_PROJECT_URL = "https://ehoiimqjovoecqjgpksl.supabase.co";
const STAGING_NETWORK_ORIGIN = "https://crashout-network-staging.pages.dev";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRICE_ID = /^price_[A-Za-z0-9]+$/;
const LIVE_TOURNAMENT_PRICE_ID = "price_1UsoMP3QTFSC6caBnKmS0xlu";

function isStaging() {
  return Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "") === STAGING_PROJECT_URL;
}

export function networkShopOrigin() {
  const origin = new URL(Deno.env.get("NETWORK_SHOP_ORIGIN") || (isStaging() ? STAGING_NETWORK_ORIGIN : NETWORK_ORIGIN));
  if (origin.protocol !== "https:" && origin.hostname !== "127.0.0.1" && origin.hostname !== "localhost") {
    throw new Error("Invalid Network shop origin");
  }
  return origin.origin;
}

export function stripeMode() {
  const staging = isStaging();
  const mode = Deno.env.get("NETWORK_STRIPE_MODE") || (staging ? "test" : "live");
  if (mode !== "test" && mode !== "live") throw new Error("Invalid Network Stripe mode");
  if (staging && mode !== "test") throw new Error("NetwØrk staging requires Stripe test mode");
  return mode;
}

function hostPriceId() {
  return Deno.env.get("NETWORK_STRIPE_POKER_PRICE_ID") || (stripeMode() === "live" ? LIVE_TOURNAMENT_PRICE_ID : "");
}

function stripeKeyAllowed(key: string) {
  const mode = stripeMode();
  return new RegExp(`^(?:sk|rk)_${mode}_`).test(key)
    || (mode === "test" && isStaging() && key.startsWith("rkcs_test_"));
}

export function pokerCheckoutReady() {
  const key = Deno.env.get("NETWORK_STRIPE_SECRET_KEY") || "";
  const webhook = Deno.env.get("NETWORK_STRIPE_POKER_WEBHOOK_SECRET") || "";
  return Deno.env.get("NETWORK_POKER_HOST_CHECKOUT_ENABLED") === "true"
    && PRICE_ID.test(hostPriceId())
    && stripeKeyAllowed(key) && webhook.startsWith("whsec_");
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
  created_at: string;
  stripe_price_id: string | null;
  stripe_shop_origin: string | null;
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

export async function stripeRequest<T = StripeObject>(path: string, form?: URLSearchParams, idempotencyKey?: string): Promise<T> {
  const key = Deno.env.get("NETWORK_STRIPE_SECRET_KEY");
  if (!key || !stripeKeyAllowed(key)) throw new Error("Network Stripe is not configured for this mode");
  const headers = new Headers({ authorization: `Bearer ${key}` });
  if (form) headers.set("content-type", "application/x-www-form-urlencoded");
  if (idempotencyKey) headers.set("idempotency-key", idempotencyKey);
  const result = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: form ? "POST" : "GET", body: form, headers, signal: AbortSignal.timeout(10000)
  });
  if (!result.ok) {
    const requestId = result.headers.get("request-id") || "";
    const requestInfo = /^req_[a-zA-Z0-9]+$/.test(requestId) ? ` (${requestId})` : "";
    throw new Error(`Stripe returned ${result.status}${requestInfo}`);
  }
  return await result.json();
}

type StripePrice = {
  id: string;
  active: boolean;
  type: string;
  unit_amount: number | null;
  currency: string;
  livemode: boolean;
};

export function matchesHostPrice(price: StripePrice, id: string, mode: "test" | "live") {
  return price.id === id && price.active === true && price.type === "one_time"
    && price.unit_amount === HOST_PASS_AMOUNT && price.currency === HOST_PASS_CURRENCY
    && price.livemode === (mode === "live");
}

export async function configuredHostPrice() {
  const id = hostPriceId();
  if (!PRICE_ID.test(id)) throw new Error("Missing Network Stripe Price ID");
  const price = await stripeRequest<StripePrice>(`prices/${id}`);
  if (!matchesHostPrice(price, id, stripeMode())) throw new Error("Stripe Price does not match the host pass offer");
  return id;
}

export function checkoutForm(order: HostOrder) {
  if (!order.stripe_price_id || !order.stripe_shop_origin) throw new Error("Host order is missing its Stripe offer");
  const shop = `${order.stripe_shop_origin}/exchange/poker`;
  const fields = new URLSearchParams({
    mode: "payment",
    "managed_payments[enabled]": "false",
    "line_items[0][price]": order.stripe_price_id,
    "line_items[0][quantity]": "1",
    success_url: `${shop}?poker_host=checkout`,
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
