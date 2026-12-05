import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.1";
import { economyGateway } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const issuer = Deno.env.get("ECONOMY_OIDC_ISSUER") ?? (url ? new URL("/auth/v1", url).href : null);
const service = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

Deno.serve(economyGateway(async (input) => {
  if (!service) throw new Error("Missing economy service configuration");
  const { data, error } = await service.rpc("economy_game_v1", input);
  if (error || !data) throw new Error("Economy operation failed");
  return data;
}, async (token, player) => {
  if (!service || !issuer) return null;
  const { data, error } = await service.auth.getClaims(token);
  if (error || !data || !["ES256", "RS256"].includes(data.header.alg)) return null;
  const claims = data.claims;
  const audience = Array.isArray(claims.aud) && claims.aud.length === 1 ? claims.aud[0] : claims.aud;
  if (claims.iss !== issuer || claims.sub?.toLowerCase() !== player.toLowerCase() ||
      typeof audience !== "string" || (claims.azp && claims.azp !== audience) ||
      typeof claims.iat !== "number" || Math.abs(Date.now() / 1000 - claims.iat) > 600) return null;
  return audience;
}));
