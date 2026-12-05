import assert from "node:assert/strict";
import { economyGateway, type GatewayInput } from "./handler.ts";

const endpoint = "https://test.invalid/functions/v1/economy-gateway";
const player = "01ba0100-0000-4000-8000-000000000001";
const key = "fixture-credential-exclusively-for-testing";

function request(body: unknown, secret = key) {
  return new Request(endpoint, {
    method: "POST", headers: { "content-type": "application/json", "x-crashout-economy-key": secret },
    body: JSON.stringify(body),
  });
}

Deno.test("validates and hashes game credentials before database dispatch", async () => {
  const calls: GatewayInput[] = [];
  const handler = economyGateway(async (input) => { calls.push(input); return { ok: true }; });
  const response = await handler(request({ experience: "killer-among-us", action: "snapshot", player }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].p_player, player);
  assert.match(calls[0].p_key, /^[a-f0-9]{64}$/);
  assert.notEqual(calls[0].p_key, key);
  assert.equal(calls[0].p_event, null);
});

Deno.test("rejects malformed or oversized data before executing a mutation", async () => {
  const handler = economyGateway(async () => { throw new Error("Unexpected invocation"); });
  assert.equal((await handler(request({ action: "snapshot", experience: "network", player }, ""))).status, 401);
  assert.equal((await handler(request(null))).status, 400);
  assert.equal((await handler(request({ action: "snapshot", experience: "Game", player }))).status, 400);
  assert.equal((await handler(request({ action: "event", experience: "guest-list", player }))).status, 400);
  assert.equal((await handler(request({ content: "a".repeat(9_000) }))).status, 413);
});

Deno.test("reports authoritative adapter denial and duplicate results", async () => {
  const payload = { experience: "guest-list", action: "event", player, event: { code: "match_completed" } };
  const denied = await economyGateway(async () => ({ ok: false, error: "adapter_unauthorized" }))(request(payload));
  assert.equal(denied.status, 401);
  const duplicate = await economyGateway(async () => ({ ok: true, replayed: true, earned: "0" }))(request(payload));
  assert.equal(duplicate.status, 200);
  assert.equal((await duplicate.json()).replayed, true);
});

Deno.test("identity binding carries only the verified client identifier to Postgres", async () => {
  const client = "01ba0100-0000-4000-8000-000000000222";
  const bind = { experience: "killer-among-us", action: "bind", player, id_token: "validated-outside-this-unit-fixture" };
  const handler = economyGateway(async input => {
    assert.equal(input.p_verified_client, client);
    assert.equal(input.p_action, "bind");
    assert.ok(!JSON.stringify(input).includes(bind.id_token));
    return { ok: true, bound: true };
  }, async (proof, subject) => proof === bind.id_token && subject === player ? client : null);
  assert.equal((await handler(request(bind))).status, 200);
  assert.equal((await handler(request({ ...bind, id_token: "untrusted" }))).status, 401);
});
