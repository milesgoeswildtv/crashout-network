# DeØen home

Signed-in members enter at `/home`. The lounge is the existing Network-audience feed. The selected highlight uses its original feed thread and private clip storage, including the existing report queue and account-level blocks. The home shows the newest visible Network clip, or the specific clip identified by `?highlight=<post-id>`. It refreshes on window focus and on the existing one-minute Hangout refresh.

The selected Network avatar comes from the member’s equipped avatar or profile upload, with the handoff portrait as a starter. Flash, Silver, and Sepia are saved separately from the existing cosmetic inventory. The home and feed replies render the portrait and finish from the same Network profile.

## FØLDED PØKER handoff

An operator can attach a verified game and, for an explicitly shareable free-play FØLDED table, its six-character table code in `network_feed.highlight_sources`. Attach only an authorized, already-published Network clip. No clip, invite, or table is seeded by the migration. The signed-in home opens the game’s `#/table/<code>` route in a separate tab and keeps the highlight in the original tab. The game checks its invite policy, signs the player in with their linked Network account, shows current capacity, and assigns seats. Closing the game tab returns to the same clip. The thread stays on Network when the room closes.

Production still needs a publishing workflow that associates authorized clips with shareable source tables. FØLDED needs a supported portrait contract to use the saved DeØen finish in the game seat. The Network home displays no inferred live capacity. A staging room is needed to exercise admission and the last-seat race against the deployed game.

## Review preview

Run `VITE_DEOEN_PREVIEW=true npm run dev` and open `/home`. This development-only entry uses two sample accounts, one hand replay, and an adjustable simulated table. Preview posts, reports, and looks are scoped to that browser’s preview storage. The production build omits the fixture entry.
