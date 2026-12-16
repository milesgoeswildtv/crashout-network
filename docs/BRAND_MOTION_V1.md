# Brand language and motion V1

[V2.2 arrival and personal HOME](ARRIVAL_HOME_V22.md) supersedes the routing and HOME layout described in this release record.

The house voice lives in `src/brandLanguage.tsx`. Use the locked expressions on editorial and welcome surfaces. Use `useBrandCopy` for optional secondary copy after a confirmed action or in an empty state. Keep the actual result, price, authorization, or error in the existing functional copy. Clean language is a browser preference under Application Preferences.

The Hangout is the default landing page. `/enter` is the editorial arrival for THE Ø, linked from Home, with the game library one step away. The welcome appears once after a signup-initiated OAuth return in the same tab when the authenticated account creation time matches that intent. Existing accounts and returns to an OAuth consent screen use the standard experience. HOME displays the authenticated profile, approved equipped theme or banner, avatar, title and server-provided REP where available.

## Motion primitives

| Primitive | Where to use it |
| --- | --- |
| `--life-press`, `--life-fast`, `--life-standard`, `--life-reveal` | 110 ms presses, 180 ms utility changes, 260 ms navigation, 460 ms reward or section reveals |
| `--life-ease`, `--life-emphasis` | Control and reveal easing |
| `--life-glow`, `--life-active`, `--life-reward` | Accent intensities for hover, active content and verified rewards |
| `LifeAtmosphere` | A clipped, pointer-transparent decorative layer with light drift. The feature preset adds an LED trace and up to three local dust points. Ooze is opt-in. Optional decorative artwork can share the depth plane. |
| `useLifeReveal` and `.life-reveal` | One intersection-triggered reveal for an editorial section |
| `.life-feedback` | One fast accent and settle on successful purchases, equips and claims. REP uses the existing level-up notification. |
| `.life-route` | A short route-change settle without remounting page content or taking over scroll or focus |
| `.life-slide` | Soft settle when a real announcement, event, or featured clip changes |

`ApplicationShell.tsx` selects identity, content, or utility level. The existing VFX engine schedules local drift, LED, dust and ooze with existing user switches, an intersection observer, visibility checks, pacing, and a capped set of concurrent animations. Identity surfaces can use pointer depth on fine-pointer devices. Touch uses timed light drift, and the constrained profile uses a lower animation budget. A hidden tab, an out-of-view target, the DEAD intensity, and system reduced motion stop or skip decorative work. Decorative layers never receive pointer events or change text opacity.

## Placement

- **Entrance, HOME and Exchange** use the layered identity preset and the occasional ooze trace. HOME reuses the approved Hangout fixture. Exchange uses the current catalog art and reacts to confirmed CØIN balance changes.
- **Sign-in, game storefronts and the community bulletin** use the identity lighting preset. The carousel keeps its existing pause, keyboard and playback behavior.
- **Objectives, REP, Legacy, the Vault and profile themes** use calmer light. Claimable objectives, verified reward confirmation, actual XP changes and earned states each get distinct feedback.
- **Feed and notifications** keep their existing event-driven cues. Preferences and account utility surfaces use a short opacity settle. Live member presence still requires a presence provider.
- **Payment, account and moderation surfaces** keep clear operational copy. The release is frontend-only and uses the existing schema, economy rules and deployment configuration.

## Verification

Run `npm run typecheck`, `npm run check:migrations`, `npm run build` and `npm run test:browser`. The browser suite requires local Supabase fixtures. Set `BRAND_MOTION_EVIDENCE=1` to capture entrance interaction frames alongside the screenshots in Playwright's output directory. Authentication and purchase checks used isolated local fixtures. Live provider sign-in, production fulfillment and performance on low-power devices remain unverified.

A desktop Chromium sample at the OVERLOAD setting observed the local dust, LED trace, drip and light drift. It logged a peak of 10 active engine animations and one browser layout pass over the sampling window. Switching to reduced motion canceled the effects and left zero animations in the scene. Mobile GPU usage and production performance remain unmeasured.

The full local Chromium regression run passed all 31 scenarios. It covered widths from 320px to 1440px, keyboard and touch navigation, signup initiation, mission claims, wallet changes, purchases, equip actions and game launch routing. The production build, type check and migration structure checks passed.
