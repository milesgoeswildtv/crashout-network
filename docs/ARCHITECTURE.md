# Architecture

CRASHOUT is the shared identity, social, discovery, and coordination layer. It does not replace the backend or gameplay systems of Poker, SHYST, REALMS, RITUALS, DEGEN, or the future MMO.

Shared: auth identity, immutable Player ID, username/display name, friends, notifications, directory. Per destination: gameplay state, rules, currency, balances, purchases, stats, and entitlements unless an approved integration contract explicitly defines otherwise.

Current: Vite + React + TypeScript mobile-first directory, gated Supabase client wiring, initial relational schema/RLS.

Next gates: auth/recovery; server-side collision-safe Player ID provisioning; private admin bootstrap; social workflows; atomic per-game wallet functions; verified game adapters; shop, achievements, leaderboards, notifications and admin UI.
## NetwØrk account economy

See the [V0.1 economy architecture and operational runbook](NETWORK_ECONOMY_V01.md) and the [game event adapter contract](NETWORK_GAME_EVENTS_V1.md). The central service owns account CØIN, XP and cosmetic ownership, while destinations own gameplay outcomes.
