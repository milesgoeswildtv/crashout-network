import { authenticateAdapter, json } from "../_shared/adapter-auth.ts";
import { pokerDatabase, UUID } from "../_shared/poker-host.ts";

Deno.serve(async request => {
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });
  if (!await authenticateAdapter(request, "poker")) return json(401, { error: "adapter_authentication_failed" });

  const text = await request.text();
  if (text.length > 4096) return json(413, { error: "request_too_large" });
  let userId: unknown;
  try { userId = JSON.parse(text)?.user_id; } catch { return json(400, { error: "invalid_json" }); }
  if (typeof userId !== "string" || !UUID.test(userId)) return json(400, { error: "invalid_user_id" });

  try {
    const db = pokerDatabase();
    const [order, profile] = await Promise.all([
      db.from("poker_host_orders").select("id").eq("user_id", userId).eq("status", "paid").maybeSingle(),
      db.from("profiles").select("username,display_name,avatar_url").eq("id", userId).maybeSingle(),
    ]);
    if (order.error || profile.error) throw new Error("Account lookup unavailable");
    return json(200, { host_access: Boolean(order.data), profile: profile.data });
  } catch {
    return json(503, { error: "host_access_unavailable" });
  }
});
