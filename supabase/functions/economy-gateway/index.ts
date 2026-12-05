import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.1";
import { economyGateway } from "./handler.ts";

Deno.serve(economyGateway(async (input) => {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Missing economy service configuration");
  const service = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await service.rpc("economy_game_v1", input);
  if (error || !data) throw new Error("Economy operation failed");
  return data;
}));
