import { json } from "../_shared/adapter-auth.ts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const experienceKey = /^[a-z0-9][a-z0-9-]{1,47}$/;
const maxBytes = 8_192;
const statuses: Record<string, number> = {
  adapter_unauthorized: 401,
  identity_proof_rejected: 401,
  unlinked_account: 404,
  rate_limited: 429,
  invalid_event: 400,
  invalid_event_context: 400,
  invalid_match_reference: 400,
  event_conflict: 409,
  event_unavailable: 409,
  unsupported_action: 409,
};

export type GatewayInput = {
  p_experience: string;
  p_key: string;
  p_action: "snapshot" | "event" | "bind";
  p_player: string;
  p_event: Record<string, unknown> | null;
  p_verified_client: string | null;
};

export function economyGateway(
  invoke: (input: GatewayInput) => Promise<Record<string, unknown>>,
  verifyIdentity?: (idToken: string, player: string) => Promise<string | null>,
) {
  return async (request: Request) => {
    if (request.method !== "POST") return json(405, { error: "method_not_allowed" });
    if (!request.body || !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      return json(415, { error: "expected_json" });
    }
    const credential = request.headers.get("x-crashout-economy-key") ?? "";
    if (credential.length < 32 || credential.length > 256) return json(401, { error: "adapter_unauthorized" });
    if (Number(request.headers.get("content-length")) > maxBytes) return json(413, { error: "request_too_large" });

    const decoder = new TextDecoder("utf-8", { fatal: true });
    const reader = request.body.getReader();
    let body: Record<string, unknown>;
    let bytes = 0;
    let text = "";
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        bytes += next.value.byteLength;
        if (bytes > maxBytes) {
          await reader.cancel();
          return json(413, { error: "request_too_large" });
        }
        text += decoder.decode(next.value, { stream: true });
      }
      body = JSON.parse(text + decoder.decode());
      if (!body || typeof body !== "object" || Array.isArray(body)) return json(400, { error: "invalid_request" });
    } catch {
      return json(400, { error: "invalid_json" });
    } finally {
      reader.releaseLock();
    }

    const { experience, action, player, event, id_token } = body;
    if (typeof experience !== "string" || !experienceKey.test(experience) ||
        typeof player !== "string" || !uuid.test(player) ||
        (action !== "snapshot" && action !== "event" && action !== "bind")) return json(400, { error: "invalid_request" });

    if (action === "event" && (!event || typeof event !== "object" || Array.isArray(event))) {
      return json(400, { error: "invalid_event" });
    }
    try {
      let client: string | null = null;
      if (action === "bind") {
        if (!verifyIdentity || typeof id_token !== "string" || id_token.length > 4096) {
          return json(401, { error: "identity_proof_rejected" });
        }
        client = await verifyIdentity(id_token, player);
        if (!client || !uuid.test(client)) return json(401, { error: "identity_proof_rejected" });
      }
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(credential)));
      const result = await invoke({
        p_experience: experience,
        p_key: Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join(""),
        p_action: action,
        p_player: player,
        p_event: action === "event" ? event as Record<string, unknown> : null,
        p_verified_client: client,
      });
      const error = typeof result.error === "string" ? result.error : "";
      return json(result.ok === true ? 200 : statuses[error] ?? 503, result);
    } catch {
      console.error("Economy gateway operation failed.");
      return json(503, { ok: false, error: "economy_service_unavailable" });
    }
  };
}
