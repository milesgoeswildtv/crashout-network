import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticateAdapter, json } from "../_shared/adapter-auth.ts";

Deno.serve(async (request) => {
  if (request.method !== "POST") return json(405, { error: "method" });
  if (!(await authenticateAdapter(request, "guest-list")))
    return json(401, { error: "adapter" });
  const body = await request.json().catch(() => null);
  if (
    typeof body?.player !== "string" ||
    body.player.length > 200 ||
    !/^gen2-[a-z0-9-]{1,40}$/.test(body.rig)
  )
    return json(400, { error: "identity" });
  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
  const result = await db.rpc("guest_match_appearance", {
    p_player: body.player,
    p_rig: body.rig,
  });
  return result.error
    ? json(503, { error: "appearance_unavailable" })
    : json(200, result.data ?? {});
});
