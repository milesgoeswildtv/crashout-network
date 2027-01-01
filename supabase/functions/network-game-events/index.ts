import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.1";
import { authenticateProgressionAdapter, json } from "../_shared/adapter-auth.ts";

const slugPattern = /^[a-z][a-z0-9-]{1,47}$/;
const identifier = /^[A-Za-z0-9:._-]+$/;

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const value: unknown = JSON.parse(text + decoder.decode());
    return value && typeof value === "object" && !Array.isArray(value)
      ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function string(value: unknown, max: number, pattern?: RegExp): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && (!pattern || pattern.test(value));
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return json(405, { outcome: "method" });
  const source = request.headers.get("x-crashout-destination") ?? "";
  if (!slugPattern.test(source)) return json(401, { outcome: "unauthorized" });
  if (!(await authenticateProgressionAdapter(request, source))) {
    // Keep unauthenticated failures at the edge so random traffic cannot write to Postgres.
    console.warn(JSON.stringify({ action: "progression_adapter_denied", source }));
    return json(401, { outcome: "unauthorized" });
  }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } });
  const body = await readBody(request);
  if (body?.operation === "entitlements" && string(body.player, 200)) {
    const { data, error } = await db.rpc("network_destination_entitlements_v1", {
      p_destination: source, p_identity: body.player,
    });
    if (error) return json(503, { outcome: "unavailable" });
    return data ? json(200, data) : json(404, { outcome: "unavailable" });
  }
  if (source === "poker" && body?.operation === "coin-terms") {
    const { data, error } = await db.rpc("network_folded_terms_v1");
    return error ? json(503, { outcome: "unavailable" }) : json(200, data);
  }
  if (source === "poker" && body?.operation === "tournament-operations") {
    const { data, error } = await db.rpc("network_folded_tournament_reconcile_v1");
    if (error) console.error(JSON.stringify({ action: "tournament_reconciliation_error", code: error.code }));
    return error ? json(503, { outcome: "unavailable" }) : json(200, data);
  }
  if (source === "poker" && (body?.operation === "coin-table" || body?.operation === "coin-tournament")) {
    const command = body.command;
    if (!command || typeof command !== "object" || Array.isArray(command)) {
      return json(400, { outcome: "invalid" });
    }
    const action = (command as Record<string, unknown>).action;
    const rpc = body.operation === "coin-table" ? "network_folded_command_v1"
      : action === "reserve_batch" ? "network_folded_event_reserve_batch_v1"
      : action === "recovery_cancel" ? "network_folded_event_recovery_cancel_v1"
      : "network_folded_event_command_v1";
    const { data, error } = await db.rpc(rpc, { p: command });
    if (!error) return json(200, data);
    if (error.code === "P0001" || error.code?.startsWith("22") || error.code?.startsWith("23")) {
      return json(409, { outcome: "rejected", error: error.code === "P0001" ? error.message : "Invalid table command" });
    }
    console.error(JSON.stringify({ action: "coin_table_error", code: error.code }));
    return json(503, { outcome: "unavailable" });
  }
  const metadata = body?.metadata ?? {};
  const validFields = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    && Object.entries(metadata).every(([key, value]) =>
      ["mode", "category", "difficulty", "friend_id", "role"].includes(key) && string(value, 64, identifier));
  if (!body || body.version !== 1 || body.source !== source
    || !string(body.id, 180, identifier) || !string(body.match, 100, identifier) || !string(body.player, 200)
    || !string(body.type, 100, /^[a-z0-9-]+\.[a-z0-9_]+$/) || !body.type.startsWith(source + ".")
    || !string(body.occurred_at, 32, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/)
    || !Number.isFinite(Date.parse(body.occurred_at)) || !validFields
    || (body.objective != null && !string(body.objective, 100, identifier))) {
    await db.rpc("network_ingestion_rejection_v1", { p_destination: source });
    return json(400, { outcome: "invalid" });
  }
  const { data, error } = await db.rpc("network_receive_event_v1", {
    p_destination: source, p_event: body.id, p_version: body.version, p_code: body.type,
    p_match: body.match, p_identity: body.player, p_time: body.occurred_at,
    p_objective: body.objective ?? null, p_metadata: metadata,
  });
  if (error) {
    console.error(JSON.stringify({ action: "progression_ingestion_error", source, code: error.code }));
    return json(503, { outcome: "unavailable" });
  }
  const status = data === "accepted" || data === "duplicate" ? 200
    : data === "rate_limited" ? 429 : data === "conflict" ? 409
    : data === "source_disabled" ? 403 : 422;
  return json(status, { outcome: data });
});
