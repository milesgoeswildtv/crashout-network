# Four-game catalog and sign-in cutover

| Network listing | Public launch | Game repository |
|---|---|---|
| Guest Łist | https://guestlist.afterdarklabs.workers.dev | milesgoeswildtv/Crashout-Guest-List |
| Shyst | https://tournament-platform-9fd.pages.dev | milesgoeswildtv/tournament-platform |
| Pokeя | https://blackglass-poker-remaster.afterdarklabs.workers.dev | milesgoeswildtv/Blackglass-Poker-Remaster |
| Killeя Amøng Us | In development | milesgoeswildtv/KILLER-AMONG-US |

Unlisted games are out of discovery, shop selection, progression, and account destination listings. Their historical records remain available for authorized operations. Their identity adapters are disabled.

The Network uses a social-only signup policy. Discord is configured. Telegram still needs its hosted OIDC provider and a verified callback. Each game website starts an authorization code flow against the Network with its own exact callback and PKCE. The game verifies the Network-issued identity and creates its own game session. Native bot and game webhook credentials have a separate operational purpose.

Public availability and Network sign-in readiness are tracked independently. Guest Łist and Pokeя can launch their existing sites. The game-side cutovers require deployed callback verification before the Network shows their identity adapters as ready.

## Release and verification

- The four-game catalog is live on Cloudflare Pages. Production browser checks at 1440, 390 and 320 pixels verified four cards, three launch links and no launch link on Killeя Amøng Us. The catalog release passed 163 database assertions and four browser scenarios. [Catalog release](https://github.com/milesgoeswildtv/crashout-network/pull/23)
- The Shyst gateway cutover passed the repository’s type checks, gameplay, OAuth and browser suite. The release workflow applies the D1 session-provenance migration before replacing the public Worker. [Shyst gateway](https://github.com/milesgoeswildtv/tournament-platform/pull/18)
- Guest Łist’s website and Telegram webview use a Network-only sign-in in the gateway branch. The native bots keep their own configuration. The branch passed 19 Worker and engine tests and eight desktop and mobile browser tests. The hosted switch requires the exact OAuth callback, Worker secrets and D1 migration 0008. [Guest Łist gateway](https://github.com/milesgoeswildtv/Crashout-Guest-List/pull/5)
- Pokeя’s gateway verifies the Network subject before creating the site session and retains the private invitation flow. The existing Worker release process validates the approved art and game flows. [Pokeя gateway](https://github.com/milesgoeswildtv/Blackglass-Poker-Remaster/pull/57)
- Killeя Amøng Us requires a Network session to open a lobby or game. Four tests cover OAuth, unauthenticated access and seat ownership. It remains in development, and the catalog has no link. The staging OAuth client has not been configured. [Killeя Amøng Us gateway](https://github.com/milesgoeswildtv/KILLER-AMONG-US/pull/1)

Only provision the destination-specific OAuth client secret on its Worker. Telegram’s central OIDC login uses a separate BotFather credential and the Supabase callback `https://qcmfnkuyinhfdxnuvneb.supabase.co/auth/v1/callback`. Enable the Telegram button on Pages after a real hosted callback succeeds.
