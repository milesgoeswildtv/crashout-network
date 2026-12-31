#!/usr/bin/env bash
set -euo pipefail

test "$SUPABASE_PROJECT_ID" = qcmfnkuyinhfdxnuvneb
probe=poker-host-release-check
probe_token="$(openssl rand -hex 32)"
echo "::add-mask::$probe_token"
deployed=false

cleanup() {
  supabase secrets unset NETWORK_POKER_HOST_RELEASE_TOKEN --remote="$SUPABASE_PROJECT_ID" --yes || true
  if [[ "$deployed" == true ]]; then
    supabase functions delete "$probe" --remote="$SUPABASE_PROJECT_ID" --yes || true
  fi
}
trap cleanup EXIT

mkdir -p "supabase/functions/$probe"
cat > "supabase/functions/$probe/index.ts" <<'EOF'
import { checkoutForm, configuredHostPrice, networkShopOrigin, pokerDatabase, stripeMode, stripeRequest } from "../_shared/poker-host.ts";

Deno.serve(async request => {
  const token = Deno.env.get("NETWORK_POKER_HOST_RELEASE_TOKEN");
  if (!token || request.headers.get("authorization") !== `Bearer ${token}`) return new Response(null, { status: 404 });
  if (request.method === "GET") return new Response(null, { status: 204 });
  if (request.method !== "POST") return new Response(null, { status: 405 });

  const check = "poker-release-" + crypto.randomUUID();
  let step = "Validate the production checkout configuration";
  try {
    if (stripeMode() !== "live" || networkShopOrigin() !== "https://crashout.games") {
      throw new Error("This check requires the live NetwØrk shop origin and Stripe mode.");
    }
    const { error } = await pokerDatabase().from("poker_host_orders").select("stripe_price_id").limit(0);
    if (error) throw new Error("The Tournament License order migration is missing.");
    step = "Read the Tournament License Price";
    const price = await configuredHostPrice();
    const form = checkoutForm({
      id: check, user_id: check, status: "pending", checkout_id: null,
      amount_cents: 500, created_at: new Date().toISOString(), stripe_price_id: price, stripe_shop_origin: networkShopOrigin(),
    });
    for (const name of [...form.keys()]) {
      if (name.startsWith("metadata[") || name.startsWith("payment_intent_data[")) form.delete(name);
    }
    form.set("metadata[release_check]", check);
    form.set("expires_at", String(Math.floor(Date.now() / 1000) + 35 * 60));
    step = "Create the unpaid Checkout Session";
    const session = await stripeRequest("checkout/sessions", form, check);
    if (session.status !== "open") throw new Error("Stripe did not open a Checkout Session.");
    step = "Expire the unpaid Checkout Session";
    const expired = await stripeRequest(`checkout/sessions/${encodeURIComponent(session.id)}/expire`, new URLSearchParams());
    if (session.mode !== "payment" || session.currency !== "usd" || session.amount_total !== 500 ||
        !session.url || new URL(session.url).origin !== "https://checkout.stripe.com" ||
        expired.status !== "expired" || expired.payment_status !== "unpaid") {
      throw new Error("The session did not match the license or expire unpaid.");
    }
    return Response.json({ check, status: expired.status, payment_status: expired.payment_status });
  } catch (error) {
    return Response.json({ step, error: error instanceof Error ? error.message : "Release check failed" }, { status: 502 });
  }
});
EOF

supabase secrets set "NETWORK_POKER_HOST_RELEASE_TOKEN=$probe_token" --remote="$SUPABASE_PROJECT_ID" --yes
deployed=true
supabase functions deploy "$probe" --remote="$SUPABASE_PROJECT_ID" --use-api --no-verify-jwt --yes
probe_url="https://$SUPABASE_PROJECT_ID.supabase.co/functions/v1/$probe"
for attempt in {1..12}; do
  status="$(curl -sS -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $probe_token" "$probe_url")"
  if [[ "$status" == 204 ]]; then break; fi
  sleep 5
done
test "$status" = 204
curl --fail-with-body -Ss --max-time 45 -X POST -H "Authorization: Bearer $probe_token" "$probe_url"
echo
