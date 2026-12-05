# Universal economy

## Audit and scope

The Network continues to use the existing Vite/React shell, Supabase profiles and roles, and Cloudflare Pages hosting. Player identity is the existing verified Network account UUID. The economy is additive to the achievement, destination discovery, identity-link, and hangout systems. The Network UI replaces the per-game shop with Store, Inventory, and Missions. Economy controls are available through Administration.

On 2026-12-04 the hosted Network's legacy wallet, ledger, product, inventory, purchase, and achievement-event tables had zero rows. The read-only Guest Łist D1 audit on 2026-12-05 found one positive wallet, one transaction, zero purchases and ownership rows, and zero active wagers. That is a point-in-time result. Guest Łist has its own D1 shop and wager settlement triggers. Killeя Amøng Us has a Durable Object piece registry with one-owner assignments and equip preferences, distinct from a spendable currency. Existing game data remains in place during development. Both destinations begin in setup state.

The migrations seed only category names, Network slots and event definitions, and registry descriptors. Currency name, symbol, issuance, merchandise, reward amounts and price schedules await approval. The central economy starts paused. There are no financial, blockchain, trading, wagering or transferable asset APIs.

## Transactions and permissions

The unexposed `economy` schema holds the balance projection, immutable posting history, purchases, versioned definitions, and entitlement grants. No client can mutate those tables directly. The public catalog wrapper exposes published eligible listings. The account, purchase, equipment and mission RPCs require the native Network session and validate the existing token audience guard. OAuth relying-party tokens remain isolated. Economy administration requires a current admin or superadmin role from the database. The gateway must present a distinct per-experience server credential to a service-only RPC in addition to running with its own service authorization.

- Values are integer units up to 9,007,199,254,740,991. API prices and balance amounts are decimal strings. PostgreSQL uses exact arithmetic, and the browser uses bigint for display and ordering.
- Each posting locks its account row, validates the resulting balance, and records the amount, resulting balance, kind, source, server time and unique account reference. Admin adjustments require an audit reason. Whole-unit balances are never written by the browser.
- A purchase locks its account and listing, validates current listing version and stock, ownership, account age, timing and item eligibility, and commits the debit, receipt and all entitlement grants together. One request UUID can replay the same receipt. Reuse against a different quote fails. Permanent sales reject any already-owned item in a bundle, so partial ownership cannot trigger a full-price purchase.
- Grants are independently sourced. Refunds add a compensating credit, revoke only the associated purchase grants, and unequip items whose final grant disappeared. Stock is managed separately by staff. A reversed grant cannot drive the account negative.
- Reported denials include codes and recent counts. Monitoring excludes unauthenticated credential failures from player records. Staff reports expose issuance, spending, balances, reconciliation, product popularity, compatibility and mission results. Reports are observational. Spending by category and cross-game purchases use the compatibility snapshot captured when the sale cleared. Bundles have their own spending category.

## Catalog, inventory and equipment

Item IDs are independent of name and version. Store listings and bundles point to item definitions. The account owns at least one active entitlement grant per item. One item can map to several experiences. Each representation declares its own stable asset ID, version, optional slot, category and availability. Adding a mapping makes it visible to existing owners. Retiring a listing preserves the receipt and ownership. Retiring a representation makes equipment unavailable without taking ownership away.

The game resolves only approved local assets with its supported version. Missing, disabled or unrecognized representations fall back to a default cosmetic. Equip decisions are made by the Network, and the game refreshes from a no-store snapshot when opening its customization view or starting a match. A cached result cannot grant currency or unlock content after a failed revalidation. Map mappings require the explicit private-content rule. The game must validate both host entitlement and its access design before using such a map. Equippable items have no gameplay attribute API.

## Missions and event scope

Definitions have versions, scheduling, recurrence, eligibility, visibility, prerequisites, optional sequencing and arbitrary objectives over registered events. Mission kinds are presentation tracks. Daily cycles reset at 00:00 UTC and weekly cycles at 00:00 UTC Monday. Runs are keyed by account, definition version and cycle. Once-ever completions survive version replacement, and overlapping completed cycles cannot produce a second reward under a new version. Published definitions are immutable apart from retirement. Active runs close at the earlier of cycle end or mission end.

Event records contain the authoritative producer, account, stable source reference, server receipt time, occurrence time and approved contextual fields. A repeated event can return its receipt but never advances progress twice. An event from an earlier closed cycle cannot fund a current cycle. An optional context filter restricts an objective to an exact approved site event, outcome or game mode. Objectives can count events, unique matches, distinct experiences, or unique Network event IDs. Sequential objectives evaluate only the current incomplete step. Hidden missions become visible upon completion. Completed missions can claim their configured currency and item rewards once. Automatic claims use the same transaction and can retry while the window remains open. Currency earned through missions or gameplay requires a configured daily cap.

A real RSVP on the existing Network side-quest table creates a durable private outbox record. Opening Mission Center processes that account's queue, with event-level deduplication and a 24-hour intake window. An RSVP records registration, not attendance. Completion posts to the existing inbox. Directory launches, browser clicks, and UI focus are not gameplay evidence.

## Migration and cutover

The migration removes browser spending and publishing against legacy per-game tables and preserves the original records. Legacy inventory is copied using the original inventory UUID as the idempotent source reference with quantity, metadata and acquisition date retained. Legacy wallet reconciliation takes the verified starting balance and an explicit whole-unit conversion ratio. The transaction stores the original balance and ledger sum side by side, records the approving operator and reason, and leaves source history intact. A repeat under the same terms returns the original receipt. A changed balance or conversion terms require a new review. The archive is visible in Inventory and staff account lookup.

Guest Łist cutover requires a fresh read-only export of wallets, transactions, purchases, inventory and unsettled wagers. Establish an approved snapshot boundary, reconcile each external identity with its verified Network account, and settle or explicitly resolve outstanding wagers before disabling legacy writes. Never convert based on chat display names or guessed IDs. Archive unmatched balances and ownership for recovery. Killeя Amøng Us needs an authorized mapping from its pseudonymous piece owner IDs to verified Network players and a reconciliation report before retiring its piece registry. [Versioned game contract](ECONOMY_GAME_CONTRACT.md)

## Verification

The development branch has no production deployment. Production catalog artwork and pricing, confirmed legacy identity mappings, and game release readiness are tracked independently from development validation. [QA report](QA_REPORT.md)

### Artwork and capability inputs for launch

Supply approved catalog cover artwork in PNG, JPEG or WebP, up to 5 MB per image. A 1600 × 900 or 1200 × 675 crop fits the Store and Inventory cards. Label separate portrait, profile border and background artwork before upload. Store art and the game-rendered cosmetic use separate records. Per experience, provide a stable asset key, exact supported integer asset version, category and optional slot. Character cards, combat sprites and profile assets can share one entitlement while remaining separate packages. Supply private map access rules and a default map contract before enabling any playable-content listing.

A limited-time offer needs the approved currency price, activation and expiry times, eligibility, configured stock, and all bundle members. A mission needs measured event definitions, completion rules, a UTC schedule, and an approved reward and earning limit. Public previews and production listings begin empty.
