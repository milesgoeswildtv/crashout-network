# Network cover artwork

The Network builds its covers from the games’ own artwork. The composition, spacing and motion are defined in `src/DestinationPoster.tsx` and `src/network.css`. The catalog can supply a cover through `cover_url` when a game has a new approved image.

| Network files in `public/art/network` | Original art |
| --- | --- |
| `guest-baddie.webp`, `guest-romeo.webp` | The Baddie and The Romeo fighter renders on the Guest Łist Telegram arcade branch, under `public/roster`. [Guest Łist artwork](https://github.com/milesgoeswildtv/Crashout-Guest-List/tree/codex/telegram-mini-app/public/roster) |
| `shyst-cover.webp` | The taped Shyst wordmark from `web/public/icon-512.png`, framed with the Network’s poster treatment. [Shyst assets](https://github.com/milesgoeswildtv/tournament-platform/tree/main/web/public) |
| `poker-room.webp`, `poker-table.webp` | The approved Poker homescreen artwork and transparent table on the After Hours branch. [Pokeя artwork](https://github.com/milesgoeswildtv/Blackglass-Poker-Remaster/tree/rebuild/after-hours-v2) |
| `headquarters.webp`, `killer-cover.webp` | The Casino Floor and Back Office scenes from `public/art/rooms`. [Killeя Amøng Us artwork](https://github.com/milesgoeswildtv/KILLER-AMONG-US/tree/main/public/art/rooms) |

The WebP exports preserve the existing art and supply size and quality levels for the hero and poster layouts. Pointer movement shifts the foreground and background independently. Entrance motion and the hero light effect are disabled by the browser’s reduced-motion preference. Mobile retains an animated entrance without needing pointer movement.
