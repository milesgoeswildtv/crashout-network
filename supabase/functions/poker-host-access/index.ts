import { authenticateAdapter, json } from "../_shared/adapter-auth.ts";
import { pokerDatabase, UUID } from "../_shared/poker-host.ts";

import { hostOffer } from "../_shared/poker-host-offer.ts";

Deno.serve(async request => {
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });
  if (!await authenticateAdapter(request, "poker")) return json(401, { error: "adapter_authentication_failed" });

  const text = await request.text();
  if (text.length > 4096) return json(413, { error: "request_too_large" });
  let userId: unknown;
  let includeCoin = false;
  try { const body = JSON.parse(text); userId = body?.user_id; includeCoin = body?.include_coin === true; } catch { return json(400, { error: "invalid_json" }); }
  if (typeof userId !== "string" || !UUID.test(userId)) return json(400, { error: "invalid_user_id" });

  try {
    const db = pokerDatabase();
    const [order, profile, coin] = await Promise.all([
      db.from("poker_host_orders").select("id").eq("user_id", userId).eq("status", "paid").maybeSingle(),
      db.from("profiles").select("username,display_name,avatar_url").eq("id", userId).maybeSingle(),
      includeCoin ? db.from("game_wallets").select("balance").eq("user_id", userId)
        .is("game_key", null).eq("currency_code", "COIN").maybeSingle() : null,
    ]);
    if (order.error || profile.error || coin?.error) throw new Error("Account lookup unavailable");
    return json(200, { host_access: Boolean(order.data), profile: profile.data, host_offer: hostOffer, ...(includeCoin ? { coin_balance: coin?.data?.balance ?? 0 } : {}) });
  } catch {
    return json(503, { error: "host_access_unavailable" });
  }
});
