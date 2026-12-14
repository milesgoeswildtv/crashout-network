# NetwØrk economy V0.1

The default production state is disabled. The three additive migrations create the controls and placeholder entitlements and leave all initial gameplay objectives in draft. Operators can run the full system in an isolated environment through the NetwØrk admin page.

## Implementation and data ownership

- The canonical account remains `profiles.id = auth.users.id`. OAuth audience isolation and the existing game link registry still apply. Legacy destination achievements remain visible. There was no reliable way to reinterpret historic destination counters as the new objective, match, or eligibility records, so the migrations leave their awards and event history intact.
- The existing `game_wallets` and `wallet_ledger` hold CØIN. The account-scoped wallet uses a null game key and a partial unique index. Earlier balances retain their destination keys and currency codes. The current balance and each ledger entry change in one transaction. A member lock serializes claims, purchases, equipment and account adjustments. The ledger uses stable source references and permits one compensating reversal per original entry. Reversals are a balance adjustment and preserve granted ownership and original receipts.
- `shop_products`, `shop_purchases` and `player_inventory` remain the records for purchases and account ownership. Private catalog metadata adds rarity, acquisition method, price, compatibility, collections, bundles, and product requirements. An administrator can adopt an existing published single cosmetic by attaching metadata to the existing product ID with the original destination in its compatibility array. This retains previous purchase and ownership rows. Unmapped legacy products and entitlements remain visible in destination commerce. Guest Łist rig, default, bundle and publication rules remain in the signature armory. PØKER chips, PØKER host passes and destination commerce keep their established accounting.
- The server calculates prices. The purchase quote is an equality check so a changed price requires a new confirmation. The request UUID identifies a retry, and ownership is unique per account and product. A bundle grants compatible member entitlements through those same inventory rows.
- Assignment is lazy on member reads and accepted events. Daily rotations use UTC dates, and weekly rotations use Monday UTC. Assignment snapshots include eligibility, conditions, reward values and product IDs. Incomplete expired and replaced assignments stop progressing. Completed assignments can be claimed across resets. One free daily reroll draws from eligible missions that have never appeared in the rotation. When the pool is smaller than the configured slot count, the system assigns the eligible subset.
- Game facts can advance multiple assignments in a transaction. Verified match-completion and match-win facts also advance network-wide accomplishments. Completion-derived goals increment when a gameplay mission reaches its target. Goals that themselves count completed missions do not recursively create completion credits. Event challenges are gated separately. Random-role daily and weekly objectives require a verified role-independent alternative. Mission conditions use equality on a small metadata vocabulary.
- XP has its own append-only award ledger and cached total in the private schema. One selected, versioned level curve defines thresholds for the backend and roadmap. Rank and level-milestone configuration is independent of item rarity. Every reached milestone is reconciled on member reads and XP changes. Progression corrections retain XP above the level cap and already-granted unlocks. Public member rank visibility uses the existing verified-progress preference and respects blocks.
- Stash equipment is scoped by account, destination and cosmetic slot. Authorized game adapters receive compatible owned product IDs, asset references, and whether an item is equipped. Network profile cards render equipped profile assets. A game client must still implement its own compatible renderer.
- RLS remains enabled on exposed tables, and the private economy schema has no browser privileges. The Edge Function's only privileged database permissions are accessed using a server-held service credential. Member and staff RPCs enforce authentication and NetwØrk token audience, and staff mutations write to the existing audit log.

## Operating the system

Open `#admin` and expand **NetwØrk economy and progression**. Configuration records are editable JSON with typed database constraints, existing-record pickers, and starter templates. Configuration changes require an audit reason.

| Task | Control |
| --- | --- |
| Create, edit, schedule, duplicate, or archive missions | Mission definitions. Keep `state: "draft"` until the source and event have staging evidence. Set UTC timestamps for schedules. Leave `coin` and `xp` null to use difficulty defaults. |
| Publish cosmetics | Upload a raster image, enter its asset URL, choose one of four rarities and an acquisition method, then set `published`. Use `price_override` or a category default. Use an empty `games` list for NetwØrk-wide compatibility. |
| Adopt a destination cosmetic | Supply its existing `product_id`, set the matching destination in `games`, and verify the original entitlement from an existing customer's account. Do not create a new SKU for an already-owned item. |
| Publish a bundle | Use category `bundle`, give it a price and a finished preview, and supply market cosmetic IDs in `members`. Each item keeps its own game compatibility and ownership. |
| Change thresholds or rank rewards | Insert a new level-curve version, select it in Settings, and edit ranks or level reward mappings. Check unlocked items ahead of a curve switch, because previously granted items remain owned. |
| Correct an account | Load it by its six-character Player ID. Record a signed integer correction, grant a cosmetic, or reverse a CØIN ledger entry by UUID. The original transaction stays in the ledger. |
| Review economy health | Inspect issuance, spending, circulating supply, balances, mission rates, XP and level distribution, transaction reconciliation, and ingestion rejection/duplicate counters. Review flagged transactions in the same admin panel. The simulator estimates days to acquire each rarity using completion frequency and reward assumptions. |

Published market cosmetics use claimable mission CØIN. Before opening a catalog, verify a healthy supply of recurring, role-independent missions and validate the acquisition simulator against actual participation. The current placeholder records include the seeded milestone and STREET CRED artwork requirements. Text titles can be equipped as soon as they are earned.

## Staging and production prerequisites

1. Back up the target and run the normal Supabase migration dry run. Compare legacy profiles, PØKER host entitlements, existing inventory quantities, receipts, and legacy wallet balances before and after applying the additive migrations in staging. Check both aggregate ledger reconciliation and per-wallet mismatch counts.
2. Deploy the `network-game-events` Edge Function to staging. Configure per-game hashed adapter keys only in secrets. Deploy the corresponding staging Worker using the [game adapter contract](NETWORK_GAME_EVENTS_V1.md).
3. Run the NetwØrk database suite, browser suite, Edge checks, and game tests. In staging, finish an eligible match from real test accounts, observe one accepted event per terminal fact, and retry delivery. Validate duplicate handling, result privacy, reward claims, inventory propagation, and appearance where supported.
4. Record the staging evidence in the administration audit reason before marking individual events verified and enabling their mission definitions. Check that the mission rotation, reroll pool and published catalog match the intended release. Disabling the feature flag pauses player mutations and ingestion while retaining their records. Source and event toggles can stop an individual integration.
5. Use the environment's production release process after staging passes. The migrations, Worker flags, and Edge secrets are separate controls. No live environment changes are required to review the code.

Use the deployment platform's backup and point-in-time recovery process for systemic corruption. For a single erroneous ledger entry, prefer the audited reversal. For an incorrect XP award, use the audited XP correction. Legitimate legacy activity should remain in its source ledger until its amount and account mapping are independently verified.

## Implementation verification

The NetwØrk checkout was based on `2a00142` and the game checkout on `ff3a57c`. The NetwØrk build, typecheck, and migration structure check passed. The database chain passed on a clean PostgreSQL 15 database using the application's Auth and Storage schema fixtures. Fourteen pgTAP suites passed 252 assertions, and the separate signature-armory SQL regression passed. A second database upgrade preserved a seeded profile, destination wallet balance, receipt, inventory quantity, achievement, and paid PØKER host access.

All 18 Playwright tests passed, including the mobile dossier and stash flow, concurrent claims and purchases, and the existing social, identity, armory, and PØKER screens.

The game Worker build passed its Wrangler dry run, and 102 game tests passed. The progression gateway passed Deno type-checking, and four adapter and PØKER gateway tests passed. A local smoke test projected a completed game from authoritative match state, authenticated it through the Deno Edge handler, wrote progression through PostgREST and PostgreSQL, and claimed the CØIN, XP and cosmetic entitlement. Retrying the event and racing the claim produced one award.

The full local Supabase Docker distribution exceeded the environment's image storage capacity. PostgreSQL, PostgREST and the Edge handler ran as separate local services for verification. Browser Auth and Storage used fixtures.

The hosted staging run on December 14, 2026 verified Supabase OAuth, the configured Edge adapter secret, and live Worker alarm delivery. Six test accounts completed one LOCKDOWN V3 match using the normal game clock. All six terminal events arrived, one replay was deduplicated, and concurrent claims credited each account with 100 CØIN, 150 XP and one FIRST OFFENSE avatar entitlement. [Hosted verification run](https://github.com/milesgoeswildtv/crashout-network/actions/runs/49201840840)

The staging workflow deploys from `staging/network-progression` to its dedicated Supabase project, Pages site and Worker. It reserves short-lived test accounts through stage-only SQL and restores the temporary economy switches after verification. The production release workflow continues to use the `production` environment and the repository migrations.
