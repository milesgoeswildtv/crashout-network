# CRASHØUT Network architecture

## Repository audit

The starting revision was `481d456` on `main`. The repository contained a React 18, Vite 6, TypeScript SPA, a Git-connected Pages project, and a Supabase backend with Auth, Postgres, Storage, Realtime and three destination Edge Functions. The history already contained server-side player provisioning, role and moderation RPCs, social connections, shop and achievement foundations, avatar Storage, and destination OAuth isolation. There was no Wrangler configuration or separate hub server. The original dashboard embedded the destination list and served mainly as a brand entry screen. The existing administration screen had no destination availability or announcement mutations.

## Decisions

- Keep the production Pages project and the hosted Supabase project. The network serves its browser UI through Pages and uses versioned Postgres interfaces for shared state. Destination servers retain their gameplay and call trusted Edge Functions where supported.
- Keep the existing enum-based identity, progression, and economy contracts. Add a text-keyed discovery catalog that optionally maps to one of those integrations. New unintegrated destinations can be listed via SQL without requiring an application rebuild or enum change.
- Keep Auth managed by Supabase. Existing Discord and Telegram browser flows share the same player account, subject to provider configuration.
- D1 would duplicate the existing Postgres identity and activity data. Existing Supabase Storage serves player uploads, so R2 is unnecessary for this release. KV and Queues can be reconsidered when the network needs cross-region caching or durable asynchronous distribution. Workers remain appropriate for independent game adapters.
- Preserve the active Cloudflare project namespace and Git integration. AFTERDARKLABS is the intended umbrella name. The connected account uses its existing account label and the hub keeps its established project name and URL.

## Asset inventory

The starting Git tree contained no checked-in logos, photos, illustrations, font files, or destination cover files. Brand material in source consisted of the CRASHOUT wordmark, a CSS lettermark, DM Sans, DM Mono, Barlow Condensed, acid green, and Lucide icons. The hub retains these ingredients and uses the manifesto’s CRASHØUT spelling. The directory supports optional approved HTTPS covers. Until approved artwork is supplied, cards use destination names and categories with typographic cover treatments. Supply official destination marks and licensed covers for SHYST, Poker, REALMS, RITUALS, DEGEN, and Guest Łist.

## Risks and sequence

| Risk | Mitigation or outstanding dependency |
|---|---|
| Hosted migration history uses timestamp versions for three legacy identity migrations | Matched all three hosted SQL bodies to repository SQL and aligned their filenames with the stored version IDs. |
| An unverified destination could capture player traffic | Launch requires a verified and enabled integration in automatic mode. Administrative restrictions can remove the hub entry. Destination-managed access still needs its own enforcement. |
| External sign-in or game services can fail independently | Directory and dashboard fetch hub records without calling destination servers. Keep per-destination verification gates. |
| Hub clicks could be mistaken for gameplay | Label counts as hub launches. Keep achievement and game telemetry contracts separate. |
| Public API grants can bypass accidental UI-only checks | Enforce Postgres grants, RLS, JWT audience checks and role validation. |
| New backend may be missing at frontend deploy time | Verify migration first, confirm API availability in preview, then deploy the frontend. |

Delivery order was inventory and audit, catalog schema and dashboard, account and navigation continuity, administrative controls, regression testing, production migration, then Pages deployment. Live gameplay feeds, provider end-to-end verification, and destination-specific production rollouts remain separately gated.

## Asset 08 motion

The Asset 08 shell owns decorative motion through a React provider, a single scheduler, and browser-native animation. The motion layer receives the existing route, rendering readiness, and authenticated product events. It does not authorize actions or write domain state. The artwork, playback contract, event hooks, and QA are recorded in [Motion and VFX](MOTION_VFX.md).
