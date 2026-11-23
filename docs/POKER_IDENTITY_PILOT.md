# Poker identity pilot

## Production findings

Checked on 2026-11-23. The Poker origin is `https://blackglass-poker-remaster.afterdarklabs.workers.dev`. The root returns the Poker application. The current Worker is version 300, restored by an explicitly annotated rollback. Its `status`, `start`, and `callback` routes under `/api/auth/crashout/` each returned HTTP 200 with the app's HTML shell. The approved rebuild source has a handler for those routes. The live version does not serve it.

The hosted Supabase OAuth client named **Crashout Poker** is confidential, uses `client_secret_basic`, and registers `https://blackglass-poker-remaster.afterdarklabs.workers.dev/api/auth/crashout/callback`. The production Worker lists the expected OAuth client ID, client secret, and Poker adapter secret binding names. The binding inventory cannot establish matching values. The hub registry reports `adapter_required`, with public launch disabled. Separate Poker code and rollout approval are required for returning CRASHØUT sign-in. The current rebuild handler only links after an existing Poker login.

## Private verification

The hub migration adds `destination_verification.poker_identity_pilots`. A database operator can approve one exact CRASHØUT Auth UUID and canonical Poker account ID pair for up to 24 hours. The table is outside the Data API and the service role cannot issue approvals. The existing gateway must still authenticate Poker's adapter and verify the OIDC issuer, signature, audience, nonce, and subject. A submitted pair must match the approval while the registry is `adapter_required`. Maintenance and disabled states reject the pilot. Legacy link tokens still require public readiness.

After the Poker release is approved, deployed, and reachable, run the smoke check from the hub repository.

```sh
node scripts/check-poker-oidc-deployment.mjs
```

Pass an approved HTTPS Worker origin as the first argument for a different environment. In a proxy-only environment with Node 24, set `NODE_USE_ENV_PROXY=1`. A pass proves the existing-account routes are live and reject unauthenticated requests. It leaves authenticated exchange and returning sign-in as separate checks.

Use the Supabase SQL Editor to provision an eligible disposable identity pair after both accounts are verified in their own systems. Replace these two values with the exact IDs.

```sql
insert into destination_verification.poker_identity_pilots
  (user_id, external_player_id, expires_at)
values
  ('<disposable-crashout-auth-uuid>', '<canonical-poker-player-id>', statement_timestamp() + interval '1 hour');
```

Complete the browser flow while signed in to both disposable accounts. Confirm that a single Poker mapping exists in the hub and that the first claim has a `destination.sso_pilot_identity_claimed` audit event. Repeat linking with the pair and confirm there is still one mapping and one audit event. Verify that a different pair, an expired approval, and disabled or maintenance registry states refuse a claim. Remove pilot approval when done. The created mapping follows the existing `game_links` lifecycle.

Enable public Poker discovery only after the approved Worker serves the new bridge, central and destination credentials are confirmed by the actual exchange, returning sign-in resolves the correct Poker account, and the existing release gates pass. Keep the explicit Poker production release approval and its source and asset checks.

## Verification record

The hosted project recorded migration `20261123120512_poker_identity_pilot`. The post-migration query found zero pilot approvals and zero Poker claims. Poker remains Coming soon, SHYST is Available, and the service role has no access to the pilot schema. The live Poker smoke check still fails on each route with HTTP 200 HTML.

The approved Poker source revision `2bda828` passed an isolated existing-account flow with fixture Discord, OIDC, and account-storage responses. It required an existing Poker session, generated an S256 PKCE challenge, bound the nonce and canonical account ID to the central claim, and rejected mismatched state and callbacks after the flow cookies were cleared. This established the behavior of the source handler. The hosted browser exchange still requires the approved Worker release and disposable accounts.
