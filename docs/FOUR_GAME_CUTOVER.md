# Four-game catalog and sign-in cutover

| Network listing | Public launch | Game repository |
|---|---|---|
| Guest Łist | https://guestlist.afterdarklabs.workers.dev | milesgoeswildtv/Crashout-Guest-List |
| Shyst | https://tournament-platform-9fd.pages.dev | milesgoeswildtv/tournament-platform |
| Pokeя | https://blackglass-poker-remaster.afterdarklabs.workers.dev | milesgoeswildtv/Blackglass-Poker-Remaster |
| Killeя Amøng Us | https://killer-among-us.afterdarklabs.workers.dev (in-development playtest) | milesgoeswildtv/KILLER-AMONG-US |

Unlisted games are out of discovery, shop selection, progression, and account destination listings. Their historical records remain available for authorized operations. Their identity adapters are disabled.

The Network uses a social-only signup policy. Discord and Telegram are configured. Both authorization handoffs are available on the Network. Each game website starts an authorization code flow against the Network with its own exact callback and PKCE. The game verifies the Network-issued identity and creates its own game session. Native bot and game webhook credentials have a separate operational purpose.

Public availability and Network sign-in readiness are tracked independently. Guest Łist, Pokeя and Killeя Amøng Us can launch their existing sites. The game-side cutovers require deployed callback verification before the Network shows their identity adapters as ready.

## Release and verification

- The four-game catalog is live on Cloudflare Pages. Production browser checks at 1440, 390 and 320 pixels verified four cards, three launch links and no launch link on Killeя Amøng Us. The catalog release passed 163 database assertions and four browser scenarios. [Catalog release](https://github.com/milesgoeswildtv/crashout-network/pull/23)
- The Shyst gateway cutover passed the repository’s type checks, gameplay, OAuth and browser suite. The production workflow applied D1 migration 0005 and published the Worker and Pages app. Hosted desktop and mobile tests reached its registered OAuth handoff, and retired login endpoints returned 404. The old direct Discord website bindings were removed from the Worker. [Shyst gateway](https://github.com/milesgoeswildtv/tournament-platform/pull/18)
- Guest Łist’s website and Telegram webview use a Network-only sign-in in the gateway branch. The native bots keep their own configuration. The branch passed 19 Worker and engine tests and eight desktop and mobile browser tests. Migration 0008 is installed on the isolated preview D1 database. Register the exact preview callback and bind the OAuth client ID and secret before a hosted sign-in test. The public site still uses its prior flow. [Guest Łist gateway](https://github.com/milesgoeswildtv/Crashout-Guest-List/pull/5)
- Pokeя’s gateway verifies the Network subject before creating the site session and retains the private invitation flow. The existing production workflow passed 63 browser scenarios and verified the approved art before deploying. Hosted desktop and mobile tests reached the registered OAuth handoff, and retired login endpoints returned 404. The old direct Discord website bindings were removed from the Worker. Existing player and purchase records remain in storage, and new Network sessions use a dedicated stable player ID. [Pokeя gateway](https://github.com/milesgoeswildtv/Blackglass-Poker-Remaster/pull/57)
- Killeя Amøng Us is an in-development playtest. Its production Worker uses a registered confidential OAuth client with PKCE and accepts Network sign-in for gameplay. On 2026-12-02, the Network published its launch URL and verified the hosted handoff to the Network’s Discord and Telegram choices. Guest lobby creation and local test sign-in are blocked on the hosted Worker. A full return from an authenticated provider still needs a live player account. [Killeя Amøng Us gateway](https://github.com/milesgoeswildtv/KILLER-AMONG-US/pull/1)

Only provision the destination-specific OAuth client secret on its Worker. Telegram’s central OIDC login uses a separate BotFather credential and the Supabase callback `https://qcmfnkuyinhfdxnuvneb.supabase.co/auth/v1/callback`. Enable the Telegram button on Pages after a real hosted callback succeeds.

### Remaining hosted verification

A signed-provider fixture exercised each game’s token exchange and session creation. Hosted browser checks for Shyst and Pokeя reached the live OAuth handoff. An authenticated Discord account still needs to complete consent and return to each live game. Telegram’s hosted provider accepts the registered callback and the Pages control is enabled. Completing a hosted Telegram sign-in still requires an authenticated Telegram account.
