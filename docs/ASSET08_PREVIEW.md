# Asset 08 visual system

Asset 08 is the default Network presentation. The root opens Afterhours, and `/asset-08` remains an alternate entry URL. The separate `/oauth/consent` route continues to handle game authorization.

The design was reviewed in development and merged as `a8d11f6` through PR #32 with Cloudflare deployment skipped. The approved release promotes that design to the root. Run `npm run dev` and open `http://localhost:5173/` for local development. The existing development Supabase settings enable account and catalog features.

## Package review

- Inventoried the four archives in the supplied Dropbox folder. Part 4, `crashout-asset08-website-prototype`, was the implementation reference.
- Reviewed the modular HTML, stylesheet, original wordmark CSS, README, manifest, demo JavaScript, and all three supplied screenshots. The standalone HTML embeds 22 WebP references to 17 distinct files. Each matched a file in the modular package by SHA-256.
- Copied the 27 original WebPs without conversion or edits. The supplied manifest and [artwork checksums](../src/asset08/art/SHA256SUMS) record the source files. [The wordmark stylesheet](../src/asset08/wordmark.css) is byte-identical to the supplied file. The base housing, letter fragments, contamination, spill, and drops use the original layers, alignment, and timing.
- The locally scoped presentation uses the supplied charcoal, violet, and green treatments. It reuses the texture, halo, fluorescent fixture, crack, contamination, and broken arcade arc artwork. The existing game cover images are retained alongside the supplied arena art.

## Integration decisions

| Part of the prototype | Integrated behavior |
| --- | --- |
| The hangout and rooms | Afterhours opens the current Network feed. The lounge opens the current Friends feed. Posting stays within the selected audience. The composer sends on Enter and accepts a line break with Shift+Enter. Clips, reactions, threads, editing, deletion, and reporting use the existing feed. |
| Side quests and Call Øuts | These open the existing events calendar and player challenges. The rail uses the current RSVP itinerary, expandable feed, and CrashØut FM. |
| Presence and messages | Your circle shows up to five accepted friends from the existing friendship and profile records. People search, notifications, and account access route to the existing screens. Chat rooms, private messaging, and live presence would require new services. |
| The Ø | The supplied arena banner opens the current catalog. All four destinations, their artwork, availability, filters, and launch rules come from the current app. Signed-in launches still use the existing launch RPC. |
| Network tools | The tools menu retains access to the Network dashboard, progression, shop, account, and role-gated administration. The main app still owns auth and the role check. |
| Effects | The browser’s motion preference suppresses animation. The separate Effects control also turns off ornamental layers while retaining the base wordmark and arcade art. Visual preferences have their own keys for this route. |
| Release boundary | The app loads the Asset 08 layer for Network routes. The existing consent route stays on its separate entry screen. The prototype JavaScript stays out of the app. The release uses the existing database schema and game integrations. |

## Browser comparison

Chromium rendered the integrated hangout and arena at **1440 × 1000**, **390 × 844**, and **320 × 812**. Side-by-side captures compare the first viewport at the supplied design sizes. The signed-in comparison uses labeled fixture content so the effects, spacing, and controls can be compared without production writes. Full-page captures include the real interface sections below the initial viewport.

- **Desktop hangout.** The header, left room list, violet conversation panel, and right arena tile follow the supplied composition. The friend list uses real account fields instead of online badges. Reply links, the clip composer, and the event and radio modules extend the page beneath the reference.
- **Mobile hangout.** The horizontal room selector and fixed four-item navigation match the reference structure. The tools menu and readable posting controls take additional space. A decorative halo caused a 10 px overflow at 390 px during the first pass. It was contained, and the follow-up checks found no horizontal overflow in either view at all three widths.
- **The Ø.** The arena keeps the supplied broken arc and acid-green signage. The live catalog renders four games with its existing covers and filters in place of the two prototype placeholders. Compact desktop covers keep launch controls in the first rows. Mobile uses one column.

## Verification and open items

- The preview passed TypeScript, migration validation, production build, and checksum verification. The release serves the verified artwork on the root. What’s Happening and CrashØut Royalty remain on the Network dashboard in the Tools menu.
- Three Chromium scenarios passed. They covered artwork and layouts, friends-only publishing, reactions and thread navigation, RSVP persistence and itinerary, protected administration, game launch handoff, the auth dialog and Discord PKCE start, and saved and reduced-motion preferences.
- The unchanged database migration history and authorization suite passed 183 pgTAP assertions on isolated PostgreSQL with representative Supabase identity and Storage schemas.
- Browser checks used isolated request fixtures with the existing React components and API contracts. A live provider sign-in, live gameplay session, and real iOS/Safari pass remain unverified for this route. The existing OAuth flow returns to the standard application root, which now displays Asset 08.
