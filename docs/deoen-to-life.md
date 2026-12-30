# DEØEN TO LIFE

## Repository audit

This work starts from `main` at `53f5d7a`, which includes the persistent resident from PR #57. `FigureProvider` supplies the active Workshop fit. `ResidentLayer` owns the body portal and existing roam bag, CSS travel, WebGL viewport, and paper-doll fallback. The Application Shell and providers persist through client navigation. The Home presentation and Workshop still use their existing renderers and routes.

The Workshop uses `network_economy.degen_loadouts` and `degen_parts`. The Exchange uses `network_economy.items`, `network_economy.rarities`, and `public.shop_products`. Ownership lives in `public.player_inventory`. CØIN uses the global `public.game_wallets` row and `public.wallet_ledger`. AfterhØurs already provides audience checks, rate-limited posting, and moderation. D2D uses existing friendships, blocks, public player identity, and the player-report queue. The existing Messages experience has no private one-to-one delivery table to reuse.

## DEØEN FASHION contract

| Contract | Authority |
| --- | --- |
| Owner identity | `public.profiles.id` from the authenticated NetwØrk session. |
| Companion identity | `deoen_life.companions.id`, stable and unique per owner. Outfit selection never changes it. |
| Equipped cosmetics | Active Workshop loadout via `network_degen_loadouts_v1`. Slots and accessories use existing Workshop part IDs. |
| Catalog and rarity | `network_economy.degen_parts.product_id` joins to the Exchange product UUID. Rarity references the existing `network_economy.rarities.id`. Display names are catalog data. |
| Inventory and entitlements | `public.player_inventory` via `network_economy.grant_item`. Provenance shows the award source and adventure ID. The existing Vault observes the shared economy refresh event after claim. |
| CØIN | `network_economy.coin` with source `deoen-adventure` and the adventure UUID as reference. |

No DEØEN FASHION ref was available during this work. Confirm the final tier mapping and which published earned DeØen components may drop. The migration adds an empty loot allowlist and leaves the existing catalog and Workshop migrations untouched. When FASHION changes an integration surface, adapt the companion's eligibility lookup or renderer input to the shared source.

## Lifecycle and state

The portal derives interaction, departure, return, notification and idle behavior from the current account's companion response. The existing movement preference and reduce-motion settings still apply. On-site navigation uses the same resident DOM and viewport. The figure hides while an adventure is away. An initial state read prevents an away figure from flashing back into view across refresh. Menus and panels are nonmodal and dismiss on outside pointer interaction, Escape or navigation.

An authenticated NetwØrk session generates a saved set of three server-selected offers. Offers are scoped to the owner and expire after 30 minutes. Starting one requires an equipped Workshop fit and an enabled economy. Start snapshots the premise, XP and odds. Each active trip has a database timestamp and a unique unsettled-trip constraint. PostgreSQL compares its clock against `ready_at` on reads and claims. The shell checks when the tab comes into view, on focus, at the expected deadline, and every 15 seconds while visible. A return is eligible at its deadline even when no browser or background worker is running. The return and D2D badges live on the resident. While away, unread messages stay in the inbox and the badge waits until return.

Claim acquires the shared economy member lock and locks the adventure row. XP, CØIN, inventory, limited cosmetic stock, the immutable report, discovery provenance, and settlement records commit in one transaction. Retrying returns the same stored report. The audit links the settlement to the central wallet entry and XP event. Claim time controls current catalog availability. Account XP and REP stay in the existing account progression system.

## Content and operating configuration

Database operators can edit the following private configuration tables in a reviewed SQL transaction. Changes require no application rebuild. Preserve at least three enabled level-one premises with complete compatible content.

- `deoen_life.progression` and `unlock_rules` control the live XP curve and milestone thresholds. The provisional level cap is 30 with an 80 XP first step and a 35 XP increase per level. Earned unlocks persist. A configured curve change recalculates the displayed level from lifetime XP. New unlock rules evaluate on the next eligible XP event.
- `premises` controls availability, adventure tier, duration, XP, and CØIN ranges and odds. Initial adventures run 3–10 minutes and grant 25–60 XP subject to the selected premise.
- `locations`, `characters`, and `beats` hold original fictional content. A premise selects a compatible location, two distinct compatible characters, and authored beats by theme, personality, and rarity. Each adventure uses a stored seed. A prior encounter can supply a recurring event callback, familiar location and a friend or rival state. The engine tries alternate combinations against the most recent 50 signatures, with a 32-attempt bound. Stored prose remains stable across future content edits. User names, messages, and other account profile text never enter story generation.
- The [Unified CØIN configuration](UNIFIED_COIN.md) stores exact integer billionths of probability. The existing `cosmetic_rates` records retain announcement eligibility. CØIN and cosmetic-tier selection are independent. The cosmetic roll is exclusive across tiers. A selected tier with no eligible drop yields no cosmetic. Eligibility requires an explicit `loot_pool` entry for the premise, a published earned item, a valid availability window, fulfilled prerequisites, stock, and no existing inventory row. The product UUID is the Exchange identifier, while the Workshop still uses its part ID. Current marketplace publication uses `network_economy.items.published`.

| Proposed tier | Current catalog reference | Units out of 1,000,000,000 | Rate |
| --- | --- | ---: | ---: |
| Ð | `rare` | 20,000 | 0.002% |
| A | `legendary` | 200 | 0.00002% |
| Ø | `degen` | 2 | 0.0000002% |

The mapping and balance are provisional. Keep aggregate cosmetic units at or below 1,000,000,000. Changing rates affects newly started adventures. Operators can remove an unavailable product from the loot pool immediately. No player-facing or production shortcut can alter the database timer.

```sql
-- Example of an operator change. Confirm the product with FASHION before allowlisting.
begin;
update deoen_life.premises set coin_units = 600000000 where id = 'sandwich';
insert into deoen_life.loot_pool(premise_id,product_id)
select 'sandwich',part.product_id from network_economy.degen_parts part
where part.id = 'approved-part-id'
on conflict do nothing;
commit;
```

## Service and social interfaces

- `ingest_deoen_xp_v1` is service-role only. Register an allowed source and per-event ceiling in `xp_sources` before enabling ingestion. The trusted caller validates the producer, event, and account, then supplies a stable reference UUID. Replays against the same owner and source cannot grant more XP. The built-in adventure XP source stays internal to settlement.
- `deoen_discovery_outbox_v1` and `deoen_publish_discovery_v1` form the service-only announcement interface. Events are created for configured tiers only when the discoverer has opted in. The outbox and publisher recheck the current preference. Publication inserts anonymous configured copy into `public.network_announcements` and marks the event as published in one transaction. The discovery UUID deduplicates retries. Publishing defaults off in `deoen_life.announcements`. Connect an authorized server worker to drain the outbox when announcements are enabled.
- D2D validates an accepted friendship and checks blocks on delivery and read. The inbox only displays messages from currently eligible friends. The message is stored verbatim, with sender, recipient, timestamps and optional original-message link. A request UUID deduplicates retries. Limits are five per minute and 100 per day. Reports include the exact message and reference in the existing moderator queue. Blocking uses the existing account block and friend removal. Delivery alerts default on and can be disabled per companion.
- The journal exposes report history, XP, CØIN, cosmetic discoveries, known associates, milestones and private D2D counts. Sharing requires a player action, confirmation and audience selection. The posting path is the existing AfterhØurs RPC. If a story was already shared, a repeated request opens its existing post.
- D2D visits, gifts, shared encounters, and cooperative adventures remain outside this release.

## Migration and verification

Apply `20261229234447_deoen_to_life.sql` after the existing Workshop and economy migrations. Deploy the frontend after the RPCs are visible to PostgREST. Existing signed-in accounts receive companion state lazily when they have an active Workshop outfit. Use the existing economy settings for rollout. Review FASHION's published contract, enable approved cosmetics explicitly, and connect the announcement publisher if desired.

`supabase test db` includes `016_deoen_life.sql`. It checks trust boundaries, central rewards, idempotency, seeded content, sharing, D2D, and exact rarity boundaries. `npm run test:browser -- tests/deoen-life.spec.ts` uses the repository's local Supabase fixture and covers desktop keyboard and mobile touch, navigation without a resident remount, idle preference across reloads, cross-session timing, offline D2D, and competing claims. Its time fixture writes directly to a local test database. It is unavailable in the production UI.
