# CrashØut NetwØrk Experience V2

## What changed

- The Exchange opens with a featured storefront and published cosmetics. It includes search, curated collections, new releases, NetwØrk cosmetics, and a game directory drawn from the destination registry. Product details have artwork, compatibility, ownership and eligibility, contextual profile previews, and a separate confirmation step.
- The Vault organizes the account collection by destination, equipped state, and acquisition date. Profile customization uses a shared rendering component for the trial preview and public member profile. CØIN transaction history and existing game purchase records live under Account.
- Objectives highlights claimable rewards and current progress. Daily, weekly, and configured event categories share the existing source of progress. The Hangout shows one live objective alongside its social activity. The Events link opens the existing community calendar.
- REP presents rank, current XP, an original vector emblem, and a horizontally browsable reward track. Reached levels still unlock rewards automatically through the existing economy service.
- Legacy combines verified achievements and permanent accomplishments with separate unlocked and locked views. Achievement administration moved to Administration. The existing public progression preference is in Customize Profile.

## Navigation

The sidebar keeps its appearance, groups, widths, controls, focus handling, and drawer behavior. The renamed destinations and canonical routes are below.

| Destination | Route | Compatibility |
| --- | --- | --- |
| OBJECTIVES | `/objectives` | `/rap-sheet`, `/#missions` |
| REP | `/rep` | `/progression`, `/#rankings` |
| LEGACY | `/legacy` | `/street-cred`, `/#street` |
| THE VAULT | `/vault` | `/stash`, `/#stash` |
| THE EXCHANGE | `/exchange` | `/black-market`, `/#shop` |
| Game stores | `/exchange/<destination>` | `/black-market/<destination>`, `/#shop/<destination>` |
| Customize Profile | `/settings/account/customize` | New |
| CØIN wallet | `/settings/account/wallet` | New |
| Game purchases | `/settings/account/game-purchases` | New |

## Data and deployment

The release uses the existing React, Vite, and Cloudflare Pages project. It requires the already deployed economy and public REP catalog migrations. This change adds no database migration or environment setting.

The frontend continues to use the member economy snapshot, public catalog, objective claim and reroll RPCs, purchase RPC with an idempotency token and server-checked quote, and entitlement equipment RPC. The profile service continues to honor the existing visibility and block rules. XP thresholds, prices, rewards, rarity definitions, game event ingestion, and checkout policies stay in their existing services.

New equipment controls cover profile slots rendered by the NetwØrk. Existing destination equipment can be inspected and cleared. Offering new equipment in an external game requires a verified client consumer of the destination entitlement API. The established PØker host pass, table-design catalog and Guest Łist armory remain accessible from their game stores.

Separate seasonal placement requires a configured catalog concept or objective type. The storefront renders actual release dates, collections, and approved inventory. Legacy shows unlock dates when the achievement RPC provides them. Permanent objective-backed accomplishments currently have no unlock timestamp in the member snapshot.

## Asset handoff

The presentation registry is `src/experienceArt.ts`. The four V2 editorial vectors under `public/art/network/experience` are original compositions for the Exchange, Vault, Legacy, and neutral illustrations. They are page and category art. Actual product media still comes from the configured catalog. The REP track uses original vector level emblems for textual or artless rewards.

Game stores reuse existing approved repository artwork. The read-only production inventory check found zero currently published CØIN products, 18 internal placeholder items, 14 milestone records without finalized product art, and one enabled game-event source. With no CØIN assortment, the Exchange features the existing PØker design catalog when that game is available and keeps the registered game shops accessible. Future catalog releases still need approved SKUs and product-specific art or alternate views where appropriate. Missing or unsupported product art falls back to a neutral editorial study. Product imagery and live previews use actual asset references when available. No new character design or game content is generated.

The browser screenshots use an isolated test catalog and account. The before images come from the existing public site. The evidence package identifies both sources.

## Verification

- Production build, TypeScript, migration structure, and whitespace checks passed. The repository has no separate lint command.
- The full Chromium suite passed 28 scenarios. Follow-up runs covered both complete economy flows, the approved drawer and desktop sidebar, and the empty Exchange with its existing game collection.
- The 14 local PostgreSQL suites passed 259 assertions. Four Deno tests passed for adapter authentication and PØker checkout policy. Existing concurrency tests covered duplicate claims and double spending.
- The experience was rendered and inspected at 390px and 1440px. Dedicated checks covered 320px and 768px. Existing sidebar coverage also exercised 375px, 430px, and 1024px. Browser coverage included keyboard tabs, focus behavior, reduced motion, purchase confirmation and server rejection, retry token reuse, equip and unequip, and legacy navigation.
- An optimized-build smoke test measured the guest Exchange at 320px and 1440px with an isolated API fixture. It detected no horizontal overflow or broken visible images. Timing observations are in the evidence bundle and describe the local test run.
