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
