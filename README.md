# CRASHOUT Network — v0.1.0 foundation

Mobile-first React + TypeScript + Vite hub for the CRASHOUT network. CRASHOUT is the shared identity and discovery layer; Poker, SHYST, REALMS, RITUALS and future destinations retain their own gameplay services and economies.

## Local development
- Node.js 22+
- `npm ci`
- Copy `.env.example` to `.env.local` and set Supabase URL + anon key when configured.
- `npm run dev`
- `npm run typecheck` and `npm run build`

## Status
The Network and Friends feed supports posts, replies, reactions, reply notifications, and staff moderation. See [Feed behavior and API](docs/SOCIAL_FEED.md).

The hub dashboard and destination directory read the catalog, account activity, and announcements from Supabase. Administrators can restrict destination availability and manage announcements from the hub. See [architecture](docs/MASTER_ARCHITECTURE.md) and [QA](docs/QA_REPORT.md).

The frontend now includes Supabase authentication flows, server-side profile provisioning, player directory and friend requests, private notifications, public player profile cards, editable identity settings, and a restricted admin overview with audited role management. The shop now has isolated per-game catalogs, atomic purchase processing, private inventory, and purchase receipts. Moderation report submission/review is implemented. Wallet provisioning/top-ups, item redemption/equip flows, and destination integrations are not complete. Role changes are superadministrator-only; superadministrator grants are disabled. No destination is represented as live without a verified integration. See `docs/DESTINATION_STATUS.md` for the current hosted registry snapshot and per-destination activation gates.

Review `supabase/migrations/0001_initial.sql` before applying to a NEW Supabase project. Never expose service-role keys in browser code. Wallet and role mutations must be server-side, atomic, audited, and idempotent. Game currencies remain isolated.

First administrator setup is documented in `docs/ADMIN_BOOTSTRAP.md`; the first superadministrator must be assigned through the trusted Supabase SQL Editor, never from the client.

## Migration discipline
Apply the SQL files in filename order. The three identity migration filenames match their original hosted timestamp versions. For the hub update, see [Deployment](docs/DEPLOYMENT.md). This includes the destination registry/link gateway, OAuth client isolation, atomic destination identity claims, and unified account-link completion. The CI migration checker verifies required files and selected security invariants, but does not execute SQL or replace a live database migration test. Do not skip migrations or apply them out of order. Back up an existing project before introducing these schema changes.

## Account setup
The account screens call Supabase Auth directly. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the local environment or hosting provider. Configure Discord, Telegram, and allowed redirect URLs in Supabase. The [social authentication runbook](docs/SOCIAL_AUTH_CUTOVER.md) records provider configuration and activation status. The database trigger provisions the profile, six-character Player ID, and default player role when an auth user is created. The client cannot set Player IDs or roles. Social actions run through authenticated database functions; direct client writes to friendship and notification tables are revoked.

The project does not contain Supabase project credentials. Until a project is configured and migrations are applied, the interface intentionally reports that account services are not connected.


## Reporting and moderation
Migration `0008_player_reporting_moderation.sql` adds authenticated player reports and a moderator queue. Players can report another player from that player's public profile using a fixed category and optional details. A reporter cannot report themselves or create multiple active reports against the same target. Reports are not directly readable or writable from the browser; submission, queue access, and review transitions use scoped database functions. Moderators can take a report for review, resolve it, or dismiss it. Every submission and review transition is written to the audit log. This initial workflow does not suspend accounts, ban players, or automatically decide whether a report is valid.


## Shop and game economies
Migration `0009_shop_inventory.sql` adds per-game product catalogs, private player inventory, purchase receipts, and a server-side purchase function. Every product belongs to exactly one game and one currency code. The purchase function locks the product and wallet, checks stock and per-player limits, debits only the matching game's wallet, records a ledger entry and receipt, and grants inventory in one database transaction. A failure rolls back the entire purchase. Players cannot write balances, ledger entries, product records, receipts, or inventory directly.

Products are inactive by default and must be published through the administrator-only `admin_save_shop_product` function. Purchases intentionally fail when a player has no wallet provisioned for that exact game/currency pair; this migration does not mint currency or create balances. No currency exchange or cross-game transfers exist. Inventory is currently an ownership record; game-specific equip, consume, or redemption actions must be implemented by the owning destination rather than assumed by the hub.


Shop UI and catalog administration are included in the current CI validation scope; database execution still requires a configured Supabase project.


## Achievements and verified progression
Migration 0010 adds network- and game-scoped achievement definitions, private player progress, award records, and idempotent event ingestion. The Rankings screen now displays database-backed network counts and achievement progress. Administrators can define and publish achievements. Only trusted destination services using a server-side service-role credential may call ingest_achievement_event; browser clients cannot submit activity, edit progress, or grant awards. See docs/ACHIEVEMENT_INTEGRATION.md for the event contract. This does not create shared currencies or imply any destination integration is active. SQL still requires execution and verification in a configured Supabase project.


## Player avatars
Migration 0011 provisions the public-read `player-avatars` Storage bucket with a 2 MB limit and JPEG/PNG/WebP MIME allowlist. Authenticated players can upload, replace, or remove only objects under their own auth UUID folder. The account screen updates the profile avatar URL; social directory cards render it. Storage policies are not live until the migration is applied to the configured Supabase project.

Migration 0012 extends the authenticated public-profile RPC to include the player's avatar URL while retaining the existing block-aware visibility rules. Public profile cards do not expose private account or contact data.

## Local Supabase development and migration verification

The repository includes `supabase/config.toml` so the complete backend can be brought up locally with the Supabase CLI. Install Docker Desktop and the Supabase CLI, then run:

```sh
supabase start
supabase db reset
supabase test db
```

This starts a local Supabase stack and applies every migration in `supabase/migrations/` to a clean database. The local API URL and anon key are printed by `supabase start`; use those values in `.env.local` to exercise the frontend locally. Manual email signup is disabled locally. The browser suite uses an isolated session fixture for authenticated dashboard checks.

Pull-request CI now starts a clean local Supabase database, runs `supabase db reset`, and executes the pgTAP security regression suite with `supabase test db` before the frontend typecheck/build. This catches PostgreSQL migration failures and verifies key database privilege boundaries, not just SQL text. It does not provision or modify a hosted Supabase project.

## Hosted Supabase migration deployment

Hosted deployment is deliberately manual and is not run by pull-request CI. The `.github/workflows/deploy-supabase.yml` workflow first links the configured project and previews pending migrations. It applies them only when the workflow is manually dispatched with **Apply migrations** enabled.

Before using it, add these encrypted repository Actions secrets under **Settings → Secrets and variables → Actions**:

- `SUPABASE_ACCESS_TOKEN`: a Supabase personal access token. Create and store it directly in GitHub; never paste it into chat or commit it.
- `SUPABASE_DB_PASSWORD`: the database password chosen when creating this Supabase project. Store it directly in GitHub; never paste it into chat.
- `SUPABASE_PROJECT_ID`: the project reference shown in the Supabase dashboard URL (for this project, `qcmfnkuyinhfdxnuvneb`).

The workflow uses the Supabase CLI and these secrets only in the hosted runner. The browser application must use only the project's publishable key, configured as `VITE_SUPABASE_ANON_KEY` in the frontend hosting environment. Never put a secret/service-role key in a `VITE_*` variable, browser bundle, repository file, or chat.

For an existing project, verify the target and confirm the dry run proposes only the intended additive migration before opting in to apply. A dry run previews changes but is not a substitute for reviewing the migration plan. This workflow does not configure Auth redirect URLs, email delivery, Storage runtime behavior, or frontend hosting.


## DEGEN Workshop

Open `/degen` to assemble modular NetwØrk collectibles. See [the asset production specification](docs/DEGEN_PRODUCTION.md) for rig coordinates, authoring files, manifest ingestion, validation and release steps.
