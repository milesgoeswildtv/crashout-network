# Game economy API v1

Send HTTPS POST requests from a trusted game server to `/functions/v1/economy-gateway`. The credential in `x-crashout-economy-key` must be a random per-experience server secret of at least 32 characters. Provision its SHA-256 digest and the exact registered OAuth client UUID in the private `economy.adapter_credentials` table through authorized infrastructure. The gateway hashes the supplied key before the service-only RPC. Register the experience and leave its status at setup until identity, asset resolution and event production are verified in staging. The browser never receives the adapter credential or the internal Supabase service key.

For every call, `player` is the UUID from the owning game's already verified Network session or an authoritative identity link. It cannot come from a form, client request payload, chat username, or game lobby code. A server validates OAuth issuer, audience, expiry and subject as it does for sign-in. An event producer uses the participant identities stored in the authoritative finalized match record. It never accepts a client-supplied winner or a currency amount.

## Account binding

After the game's verified OAuth callback, call the same endpoint with `action: "bind"`, the verified `player` subject, and the current `id_token`. The gateway verifies the signature, Network issuer, exact signed audience and account subject. The token is kept outside database requests and is never logged. Set `ECONOMY_OIDC_ISSUER` on an isolated stack if the issuer differs from that stack's Supabase URL. The database records the account only if the verified audience matches that experience's registered client. Snapshot and event actions require this prior binding. This prevents a scoped adapter from querying arbitrary unbound accounts. For a legacy chat-based integration, build an approved identity-link flow before enabling the adapter.

## Snapshot

```json
{"experience":"killer-among-us","action":"snapshot","player":"00000000-0000-4000-8000-000000000001"}
```

`entitlements.inventory` contains the relevant active item and its representation. `entitlements.loadout` contains equipped assets for that game. `missions` contains currently relevant mission data, and `rewards` contains recent currency results from that experience's events. The global balance is omitted from game decisions. Snapshots are sent with `Cache-Control: no-store`. Redeem or equip inside the Network, then retrieve a fresh snapshot. Whitelist local asset IDs and require an exact supported asset version. A timeout, unknown version, retired mapping or unsupported access rule uses the default cosmetic.

## Terminal match event

```json
{
  "experience":"guest-list",
  "action":"event",
  "player":"00000000-0000-4000-8000-000000000001",
  "event":{
    "code":"match_completed",
    "reference":"persisted-match-id",
    "occurred_at":"2026-12-05T20:00:00Z",
    "context":{"match_id":"persisted-match-id","outcome":"win","mode":"manual"}
  }
}
```

Persist the provider reference, occurrence timestamp and context together when the game reaches terminal state. Uniqueness is scoped to account, experience, code and reference. Retrying the same payload returns its receipt. An altered payload using the same key returns a conflict. Require the exact persisted match ID where the event definition expects `match_id`. Only registered event codes and configured context keys are accepted. The gateway accepts occurrence times up to 24 hours behind receipt and 30 seconds ahead. Daily windows follow server UTC. Use a durable outbox, retry 429/5xx with backoff, and route persistent 4xx failures to a reconciliation queue. Currency and item reward definitions belong to the Network.

## Game readiness

- **Guest Łist** has durable terminal fight rows with participant IDs, a winner, and `finished_at`. Current chat IDs must first resolve to verified Network players. The legacy wallet and wager cutover requires an approved reconciliation.
- **Killeя Amøng Us** has verified Network subjects and Durable Object terminal results for deduction and hosted Lockdown v3. Its staged adapter stages match completion and recorded survivor escapes, and keeps both event types disabled on the Network until staging verification. The independent piece registry remains in place until a verified entitlement export is approved.
- **Network** records persisted RSVPs internally and does not accept external adapter requests that claim to be the Network.

No approval or test fixture should mark an unverified external game ready. The central gateway and database contracts can be tested independently of any live game or provider account.


## Staged worker implementations

- Killeя Amøng Us persists terminal match deliveries in the same Durable Object storage transaction as the game result. The server uses verified OAuth sign-in to bind subjects and exposes a signed-in route for scoped snapshots. The bridge is opt-in. [Killeя Amøng Us branch](https://github.com/milesgoeswildtv/KILLER-AMONG-US/tree/feature/network-economy-bridge)
- Guest Łist reads persisted D1 results through the existing cron, with a separate retry outbox and a verified chat-to-Network mapping table. It excludes legacy wager fights from the new event relay. The branch includes a server-only snapshot helper. Identity onboarding and wallet reconciliation are required before release. [Guest Łist branch](https://github.com/milesgoeswildtv/Crashout-Guest-List/tree/feature/network-economy-bridge)
