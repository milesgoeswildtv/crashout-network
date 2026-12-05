# Development log

## 2026-12-03

- Built and checked the local [Asset 08 visual preview](ASSET08_PREVIEW.md) on `/asset-08`. The route uses the original supplied artwork and existing Network services. Merged the reviewed preview while Cloudflare deployment was skipped.
- Promoted Asset 08 to the default Network homepage for the approved release. The old dashboard is available in the Tools menu, and destination authorization retains its existing consent route.

## 2026-12-02

- Built the event-led [Network hangout](NETWORK_HANGOUT.md) with My Lock-In’s, the condensed feed, a daily clip spotlight, game challenges, and CrashØut FM.

- Rebuilt the homepage and game directory around artwork from Guest Łist, Shyst, Pokeя and Killeя Amøng Us. Added layered motion with reduced-motion support, bottom navigation on mobile and a resume action driven by recorded launches. See the [artwork inventory](VISUAL_ASSET_INVENTORY.md).
- Merged and verified the visual release `f31f263` on Cloudflare Pages. See the [QA report](QA_REPORT.md) for CI and production browser results.

## 2026-11-23

- Audited the existing hub, Postgres schema, destination integration gates, hosted migration history and Git-connected Pages project.
- Built the database-backed directory, signed-in dashboard, launch activity, announcement management and availability controls. Preserved the existing Auth, social, moderation, shop and destination ownership boundaries.
- Added migration and authorization coverage. See [QA report](QA_REPORT.md) for observed results and [Deployment](DEPLOYMENT.md) for the release procedure.
- The next integration stage is to verify the deployed Poker bridge against the documented identity activation gates. Production gameplay feeds, account linking for remaining destinations and approved artwork are pending.
- Verified production’s email and Discord Auth configuration. Telegram’s custom provider is absent, so the build flag keeps its controls unavailable until provisioning and callback verification.
- Restored catalog access with Supabase’s modern publishable key while retaining the authenticated audience and destination-client checks. The hosted migration workflow’s stored access token was invalid, so the tested additions were applied through the connected Supabase API and their repository filenames were aligned to hosted history.
- Fixed the native hub JWT audience check to accept the exact authenticated audience in string and singleton-array form. Mixed audiences and destination client IDs remain isolated.

- Merged PR #18 and verified Cloudflare Pages deployment `6b450d8`. Main CI passed the database and authenticated browser suites. Production Chromium checks passed on desktop and mobile, and the hub opened the existing SHYST application.

- Rechecked Poker production. The rollback Worker serves the app shell for all three OIDC routes. Confirmed the confidential OAuth client and exact registered callback. Added a scoped, expiring hub claim pilot and a deployment smoke check. See [Poker identity pilot](POKER_IDENTITY_PILOT.md).

- Removed manual sign-up, password login, and email/password account controls from the hub. Added server-side guards for the Discord and Telegram identity policy. Listed the live Guest Łist as standalone access while the destination SSO exchange is pending. See [Network social authentication cutover](SOCIAL_AUTH_CUTOVER.md).

- Built the Network and Friends feed with text posts, audience selection, reply threads, reactions, reports and audited moderation. The feed uses the existing Network login, friendships, blocks, announcements, and notification system. See [Network and Friends feed](SOCIAL_FEED.md).

- Updated the Network to its four-game lineup. The directory advertises Killeя Amøng Us in development, and the Account screen points to game-led Network sign-in. See [Four-game cutover](FOUR_GAME_CUTOVER.md).
'

- 2026-11-24 — Verified the Shyst and Pokeя production gateway releases on desktop and mobile, and removed the retired Discord website secret bindings. Applied Guest Łist’s identity migration to its isolated D1 preview. The [four-game cutover record](FOUR_GAME_CUTOVER.md) tracks the remaining hosted provider and client registrations.

## 2026-12-03 — Site-wide motion

- Built native environmental effects and reactive lighting for Asset 08 on `feature/network-vfx`. Wired the shell, wordmark, game directory, navigation, inbox, feed, challenge cards and progression to the centralized motion engine.
- Added persisted intensity and accessibility settings, local-time atmosphere, ready-aware cinematic sequences, and disabled playback slots for authored effects. The supplied artwork remains byte-identical.
- Verified the built app and recorded responsive browser evidence, authenticated fixture flows, and rendering measurements. Production was kept outside the release. See [QA](QA_REPORT.md) and [Motion and VFX](MOTION_VFX.md).

## 2026-12-05 — Universal economy development

- Replaced the legacy shop surface on the development branch with the centralized Store, Inventory, mission and administration flows. Added an integer ledger, versioned catalog, account-bound grants, loadouts, real RSVP mission processing and safety checks.
- Audited the hosted legacy tables read-only. Staged both game Worker bridges and verified ordinary game regressions. The existing Guest Łist wallet and Killeя Amøng Us piece records need approved identity and data reconciliation before cutover. No production deployment or hosted data migration was performed. [Architecture](UNIVERSAL_ECONOMY.md) · [Game contract](ECONOMY_GAME_CONTRACT.md)
