# QA report

## Asset 08 production release

| Check | Result |
|---|---|
| GitHub CI | Passed on PR #33 and application revision `9742502` on `main`. CI covered build, database permissions, signed-in browser flows, and the destination consent route. |
| Production desktop and mobile | Chromium passed at 1440, 390, and 320 pixels. Afterhours and The Ø fit the viewport. The four directory launch URLs, Tools access to the dashboard, CrashØut FM, and the My Lock-In’s sign-in prompt were verified. |
| Artwork and motion | The bytes of the served wordmark housing matched the original Asset 08 file. All eight wordmark layers loaded. Browser reduced motion disabled wordmark animation. |
| Production authentication | The signup dialog offered Discord and Telegram only. Both started PKCE authorization and returned the expected provider redirect. A credentialed production sign-in was outside this verification. |
| Cloudflare Pages | Production deployment `7172d88b-b041-489e-8a92-1d9259a5fe43` succeeded. The public URL served the Asset 08 root. |

See the [release pull request](https://github.com/milesgoeswildtv/crashout-network/pull/33), [main CI run](https://github.com/milesgoeswildtv/crashout-network/actions/runs/47041587645), and [implementation record](ASSET08_PREVIEW.md).

## Network hangout release

| Check | Result |
|---|---|
| TypeScript, migration structure, Vite production build | Passed. |
| Database and authorization | Applied the complete migration history and passed 183 pgTAP assertions on isolated PostgreSQL with Supabase identity and Storage schemas. Checks cover private RSVPs, clip access, challenge responses, and OAuth audience isolation. |
| Cloudflare Pages preview and production | Verified the four-game lineup, both collapsible panels, the itinerary overlay footprint, and FM’s empty-station state. Checked 1440, 1100, 390, and 320 pixel viewports. Verified reduced motion at 320 pixels. |
| CrashØut FM | Browser playback, track switching, pause, and uninterrupted playback through panel and page changes passed with two test tracks. The shipped playlist remains empty. |
| Signed-in browser fixtures | Passed event RSVP and withdrawal, feed reaction and reply, thread navigation, challenge acceptance, clip posting and playback. |
| Hosted Supabase | Applied and verified migration `20261202170031`. Verified that the clip bucket is private. |

See the [Network hangout](NETWORK_HANGOUT.md) for the event, clip, challenge, and radio workflows. Cloudflare Pages deployed and served application revision `3309899`. The public sign-up dialog offered Discord and Telegram. GitHub Actions did not start the full browser suite. Member actions were checked with browser fixtures and isolated PostgreSQL, and a full signed-in production walkthrough is pending.

## 2026-12-02 visual release

| Check | Result |
|---|---|
| Build, type checking, migration validation | Passed in CI. |
| Database, destination adapter and authenticated browser suites | Passed in CI against an isolated Supabase stack. |
| Production homepage and directory | Chromium passed at 1440, 390 and 320 pixels. All seven artwork layers loaded, both pages fit the viewport, mobile navigation opened the directory and the Killeя Amøng Us playtest link pointed to its live site. |
| Motion | Desktop pointer movement shifted poster layers. The reduced-motion setting disabled the hero and poster entrance animations. |
| Production sign-in and sign-up | The desktop and mobile dialogs displayed Discord and Telegram. Telegram’s authorization page accepted the registered callback and PKCE. The signed-in return still requires a provider account. |

Cloudflare Pages reported a successful production deployment of `f31f263`. See [the visual release](https://github.com/milesgoeswildtv/crashout-network/pull/28) and [CI run](https://github.com/milesgoeswildtv/crashout-network/actions/runs/46829354369).

## 2026-11-23 release

| Check | Result |
|---|---|
| TypeScript, Vite production build, migration structure | Passed locally and in GitHub CI. |
| Dependency audit | Passed. npm reported zero vulnerabilities. |
| Clean database migration and authorization suite | Passed 100 pgTAP assertions across seven suites, including launch records, administration, public keys and OAuth audience isolation. |
| Edge Function checks | Passed the adapter authentication test and type checking of all three gateway functions. |
| Pages preview and production browser QA | Passed at Chromium viewport widths 320, 390, and 1440. Checked directory filtering and routing, sign-in and recovery dialogs, guest admin restriction, mobile navigation, and horizontal overflow. |
| Authenticated browser QA | Passed in CI's isolated Supabase stack. Covered registration, player ID, sign-in, sign-out, a recorded hub launch, guest and player admin restrictions, maintenance availability, and announcement publication and withdrawal. |
| Hosted Data API | Verified seven catalog entries, SHYST as the sole available destination, public announcement reads, and HTTP 401 for guest activity and the authenticated launch RPC. A click from the production dashboard reached SHYST with HTTP 200. |
| Hosted Auth | Email registration and confirmation are configured. Discord's hosted OAuth redirect reached Discord. Production mailbox delivery and external provider round trips require test identities. |
| Lint | The repository has no lint command configured. |

The release is deployed and publicly verified on [Cloudflare Pages](https://crashout-network.pages.dev/). The application revision was `6b450d8`, merged through [PR #18](https://github.com/milesgoeswildtv/crashout-network/pull/18). The [main CI run](https://github.com/milesgoeswildtv/crashout-network/actions/runs/45108908459) passed. See [Deployment](DEPLOYMENT.md).

Telegram's provider was absent in hosted Auth. Its controls are gated pending configuration. Gameplay telemetry and the other destination account exchanges await their owning applications. The previous local Docker attempt hit a registry throttle and insufficient storage. GitHub CI supplied the isolated database and browser runtime.

## Poker identity pilot

The database suite exercises the exact account pair, expiry, maintenance, disabled state, legacy link isolation, audit logging, repeat claims, and ordinary ready-destination claims. The approved Poker adapter source passed an isolated existing-account flow with fixtures. The live Worker smoke check found HTTP 200 HTML on each bridge route. The hosted migration is installed with zero approvals and Poker remains unavailable. See [Poker identity pilot](POKER_IDENTITY_PILOT.md).

## Social authentication and Guest Łist

The hosted API rejected a direct email signup after installing the social-account migration. The running directory reports Guest Łist as available through standalone access. Discord's authorization start is live. Telegram’s hosted provider was activated on 2026-12-02. Production verification reached its authorization screen with the exact registered callback. The authenticated return still needs a Telegram account. The new Guest Łist Worker exchange passed signed-token fixture tests and a Worker dry build. Hosted Guest Łist SSO is pending its OAuth client and Worker release. See [Social authentication cutover](SOCIAL_AUTH_CUTOVER.md).

## Network and Friends feed

The feed browser scenario uses distinct author, reader, and moderator sessions against an isolated Supabase stack. It verifies posting, Friends-only direct links before and after friendship, replies, generic reply notifications, reactions, reporting, and moderator removal. The database suite exercises the same permission boundary, OAuth isolation, block behavior, and report deduplication. Hosted migration `20261123200751_network_social_feed` was installed and verified with an empty feed and guest access denied. See [Network and Friends feed](SOCIAL_FEED.md).


## Four-game catalog and website authentication

Production browser checks at 1440, 390 and 320 pixels found only the four approved cards. There were three launch links and no link on Killeя Amøng Us. Hosted anonymous table access also returned exactly four rows after the catalog policy migration. On mobile, Discord reached the provider consent page and Telegram displayed its setup status.

Shyst and Pokeя passed their release workflows, then hosted desktop and mobile checks verified their Network-only entry and registered OAuth handoff. Their retired website endpoints returned 404. Guest Łist passed 19 Worker and gameplay tests and eight browser scenarios. Killeя Amøng Us passed four gateway and lobby tests, a Worker dry build, and desktop and mobile sign-in gate checks with fixtures. A complete hosted identity round trip still requires a signed-in provider account. See the [release record](FOUR_GAME_CUTOVER.md).

## Network motion and VFX development

The motion work on `feature/network-vfx` uses the existing Asset 08 application and preserves the source artwork and supplied wordmark stylesheet. The development branch was tested in isolation before the approved production release.

| Check | Result |
| --- | --- |
| Build and checks | TypeScript, Vite production build, migration checks, and `git diff --check` passed. The repository has no lint command configured. |
| Desktop and mobile Chromium | Tested 1440 × 1000, 390 × 844, and 320 × 812. Inspected the rendered hangout, arena, mobile settings, and challenge states. No horizontal page overflow at the three widths. |
| Mobile WebKit 27.2 | Passed touch navigation, entry and return sequences, settings, and reduced motion with iPhone 13 emulation. The visual check identified room labels wrapping inconsistently in WebKit. Mobile room names now stay on a single line in the scrollable strip. |
| Product paths | Browser fixtures exercised Discord and Telegram controls, the OAuth redirect start, private posting and reactions, reply links, event lock-in, game launch, and player admin denial. The motion tests exercised a signed-in server response for challenge arrival and acceptance, a Supabase protocol notification, the unread refresh fallback, and a newly observed feed item. |
| Motion preferences and lifecycle | All four profiles, reload persistence, disabling local time and cinematics, mobile touch, Escape and focus restoration, reduced motion in OVERLOAD, held arena entry while its catalog loads, repeated navigation, and zero tracked native animations after a hidden-tab event. |
| Custom media | Tested unconfigured slot, missing clip with a still fallback, timed frame sequence completion, cancellation, and scheduler cleanup on unmount. Native WebP/APNG decoding and video alpha capability still need verification with the authored clips. |
| Isolated GitHub CI | All migrations applied and 183 pgTAP assertions passed across 12 suites. The destination adapter authentication test, three Edge Function type checks, and all 13 Chromium browser scenarios passed. [Implementation CI run and browser artifacts](https://github.com/milesgoeswildtv/crashout-network/actions/runs/47190037787). |

### Performance sample

Measured the built application in Chromium 156 on the Cloud desktop. The desktop viewport was 1440 × 1000. Mobile used 390 × 844 touch emulation at its device pixel ratio. The table records the later of two runs on this host. Renderer task time is Chromium's `TaskDuration` counter divided by elapsed time. Frame pacing is measured with `requestAnimationFrame`.

| Profile | Sample | p95 frame interval | Intervals over 33.4 ms | Renderer task time | Peak native effects |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop ALIVE | 14 s | 33.4 ms | 45 of 693 | 5.43% | 5 |
| Mobile DEAD | 12 s | 16.7 ms | 0 of 721 | 2.07% | 0 |
| Mobile OVERLOAD | 64 s | 16.7 ms | 7 of 3,813 | 4.45% | 7 |

Mobile OVERLOAD observed independent wordmark channels, drifting light, LED behavior, dust, a seam event, and a drip. Mobile layout shift was zero and desktop measured 0.00004 cumulative layout shift. The existing WebP artwork accounted for 2.74 MB on desktop and 2.73 MB on mobile. No advanced assets were requested. The earlier desktop ALIVE sample had a 16.7 ms p95 frame interval and 3.33% renderer task time. A separate test supplied 42 ms frame intervals and verified the engine entered its constrained mode. Hiding the tab left zero tracked animations and zero transient overlays.

In a separate mobile OVERLOAD navigation run, garbage-collected DOM counts after 3, 15, and 27 round trips were 448, 459, and 459. The corresponding JavaScript heap measurements were 3.69, 4.08, and 4.20 MiB. Listener count held at 231, and every hidden-tab sample left zero VFX overlays and native animations. The measurements describe the sample window. They do not establish an indefinite heap plateau. No page errors were observed.

### Open verification

- The mobile checks used Chromium and WebKit emulation. Physical iPhone performance and transparent video playback remain to be verified.
- Hosted notification publication is absent. The read path uses verified unread rows on refresh. Live presence, typing, private messages, occupancy, and match lifecycle need authenticated event sources before their hooks can be used.
- Authored advanced effects and environmental audio are awaiting delivery. Artwork formats, dimensions, frame timing, anchors and fallbacks are specified in [Motion and VFX](MOTION_VFX.md).


### Production motion smoke checks

The production deployment at revision `f288a57` passed Chromium checks at 1440, 390, and 320 pixels. Each viewport rendered the Layered Asset 08 wordmark, played initial ignition and both arena transitions, retained the selected motion profile across reload, and paused effects under reduced motion. The live Supabase catalog returned the four approved destinations. Discord and Telegram sign-in controls rendered, and separate tests confirmed that each button initiated the hosted authorization redirect to its provider. Unauthenticated administration was denied, and the authorization consent route returned HTTP 200. The checks observed zero page errors and zero horizontal overflow. The production smoke test used a guest session and stopped at the provider handoff. Signed-in community actions were exercised in isolated QA. [Deployment record](DEPLOYMENT.md#network-motion-release)

## Universal economy development

The economy branch uses isolated fixtures for all prices, currency names, merch, mission definitions, ownership and reward values. Production approvals remain open. PostgreSQL coverage exercises exact-ledger reconciliation, invalid and insufficient balance checks, rollback after entitlement failure, duplicate purchases and claims, cross-account denial, cross-game representation additions, equipment validation, adapter identity binding and scope, event deduplication, event-specific objectives, sequential cross-game progress, UTC recurrence, expiry, automatic and manual rewards, daily caps, refund revocation, admin privileges and legacy reconciliation. The browser suite checks purchases, race handling, equipment persistence, the account display, missions, administration and mobile sizing. The first isolated CI run passed 247 database assertions and 15 browser tests. At the next revision, the expanded suite caught an equipment label discrepancy and an admin select accessible-name issue. Both were corrected and rechecked in the local browser build.

The rendered Store, Inventory, Missions and administrator views were inspected in Chromium using the compiled application and a local migrated PostgreSQL database with fixture identities. The isolated browser bought and equipped a cosmetic, displayed it on the account, claimed a mission reward, saved a catalog draft and read analytics. The two game branches passed their local unit suites and Wrangler dry builds. Any provider credential activation and approval of real rewards require staging verification before release. [Economy architecture and release inputs](UNIVERSAL_ECONOMY.md) · [Development PR](https://github.com/milesgoeswildtv/crashout-network/pull/36)
