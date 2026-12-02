# Live destination integration status

**Poker rechecked:** 2026-11-23
**Authority:** hosted Crashout Supabase registry, hosted Edge Function inventory, connected Cloudflare deployment metadata, and destination repository source.  
**Rule:** a destination is not enabled merely because its app exists, an OAuth client exists, or a browser-side identity helper exists. It must pass its own server-side identity and launch verification.

## Shared identity model

- Crashout Supabase Auth owns the canonical user identity (auth.users.id).
- The Crashout profile owns the permanent network Player ID and public identity.
- Each destination keeps its own player/account ID, gameplay records, permissions, and economy.
- game_links maps one Crashout user to one verified external player ID per destination.
- Email, username, display name, and matching provider handles are never account-ownership proof.
- A destination's server adapter proves ownership and calls the private Crashout gateway. Browser clients never receive adapter credentials or the Supabase service-role key.
- Shared progression is accepted only through trusted destination events; it does not imply shared currency or cross-game balances.

## Current public catalog

The public catalog lists Guest Łist, Shyst, Pokeя and Killeя Amøng Us. Killeя Amøng Us links to its in-development playtest. Its Worker uses the Network for hosted sign-in. The registry controls Network-side identity adapter readiness, while the catalog also supports direct links to available destination websites.

The game websites initiate their own CrashØut Network OAuth flows. The public Account screen lists the available games and points players to those entry screens. See the [four-game cutover record](FOUR_GAME_CUTOVER.md) for release evidence and pending credential setup.

## Historical backend verification of the Shyst adapter

- Hosted Crashout Supabase project: qcmfnkuyinhfdxnuvneb, active/healthy.
- Hosted migrations are applied through the unified destination identity claim migration (the repository's 20261113232939_unified_destination_identity_claim.sql).
- That migration makes the one-time link completion RPC delegate to the same atomic, idempotent claim function used by OIDC. The live function privileges were checked: only service_role can execute it.
- The live idempotency check for the existing SHYST mapping returned already_linked: true without creating a second mapping.
- claim-destination-identity, resolve-destination-identity, and complete-destination-link Edge Functions are active.
- Crashout Network's main deployment at commit 67b0d67 completed successfully on Cloudflare Pages. GitHub CI passed clean migration application, database security regression tests, typecheck, migration checks, build, adapter authentication tests, and gateway typechecks.

## Historical Poker identity pilot

See [Poker identity pilot](POKER_IDENTITY_PILOT.md) for the live Worker evidence and the restricted verification path.

The pilot established the requirements below for a verified Poker stats and identity adapter. The website gateway can independently authenticate a Network user.

1. The central claim-destination-identity function has CRASHOUT_OIDC_CLIENT_ID_POKER set to the exact registered Poker OAuth client ID.
2. The central function has CRASHOUT_POKER_ADAPTER_KEY_SHA256 set to the lowercase SHA-256 digest of the exact key held only by the Poker Worker.
3. The Poker Worker is deployed with the matching OAuth client ID/secret and adapter key.
4. The exact deployed Poker callback URI is registered in the Crashout OAuth client.
5. A disposable test player completes both existing-account linking and returning OIDC sign-in; duplicate ownership, wrong nonce/audience, replay, and disabled-destination cases fail closed.
6. The hub launch URL is confirmed against the actual production Poker deployment.
7. Only after those checks pass should Poker be changed to ready/enabled with its approved launch URL.
