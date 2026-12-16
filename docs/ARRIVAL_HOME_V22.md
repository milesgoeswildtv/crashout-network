# V2.2 arrival and personal HOME

Open `/` in a fresh browser session to see the standalone website entrance. The branded button continues immediately, and the timer continues after three seconds. Signed-out visitors reach `/login`. Members reach `/home`. The browser remembers arrival with a session cookie and a tab-local fallback. `/enter` remains a compatible alias for the website entrance.

The existing brand animation engine runs the electrical reveal only inside the arrival screen. Its layered wordmark assets carry the light reveal, with a stretching liquid neck and detached drop fixed to the damaged letter. The existing Effects controls, hidden-tab cancellation and system reduced-motion preference govern playback. Normal application navigation uses the existing shorter transitions. The sidebar's Game Library link opens `/games` directly.

Discord and Telegram use the existing Supabase OAuth handling and PKCE callback. Valid content links can return after sign-in. A recent provider attempt and the authenticated account creation timestamp identify first-account arrival. The one-time welcome is remembered per account on the device. The existing OAuth consent endpoint and legacy hash routes remain available.

## Home and The Hangout

HOME opens with the member's avatar, avatar frame, display name, username, title, banner or theme, and REP progress. The customization link opens the existing validated profile editor. The desktop composition puts NETWØRK LIVE beside the identity. The phone layout places it immediately after the compact shortcuts. The reel uses native swipe and explicit controls with manual rotation.

- NETWØRK LIVE reads published studio announcements and opens their full articles. Existing artwork represents known games and the studio.
- WHAT’S HAPPENING reads the shared events schedule and recent archive, shows local times and links to real participation and recap records.
- YOUR GAMES reads verified Game Library launch history, with available titles as a starting point for members without history.
- Objectives, invitations and friends use existing member records. Recent activity combines verified achievements, acquired cosmetics, unlocked milestones and claimed objectives.
- The Hangout lives at `/hangout`. It retains Afterhours, the composer, the community bulletin, discovery, events and the social rail. The sidebar lists Home first in NETWØRK and retains the approved layout and controls.

## Data and asset limits

The release uses the current schema, entitlements, and game and authentication integrations. The event and announcement records lack artwork fields, so the presentation uses approved studio and game illustrations. Live friend presence, external play history and dedicated cosmetic video require supporting integrations. Published news and events appear when authorized staff publish them. Evidence uses isolated records and a simulated provider callback through the real client PKCE flow.

## Checks and evidence

Use `npm run typecheck`, `npm run check:migrations`, `npm run build` and `npm run test:browser`. This project has no separate lint script. Run the browser checks against a local Supabase stack. Set `ARRIVAL_EVIDENCE=1` for extra entrance screenshots and the Chromium screencast frames from the signup walkthrough. The fixture suite verifies the fresh guest, first signup, returning member, separate Hangout and Game Library, deep-link return, and reduced-motion flows.

The final run passed all 31 Chromium tests on the isolated Supabase stack. Covered behavior includes fresh arrival, navigation across browser tabs, an intercepted Discord PKCE exchange, one-time initiation, the mobile news swipe, preserved OAuth consent return, and the existing purchase, progression and social flows. The production build, TypeScript and migration structure checks also passed.
