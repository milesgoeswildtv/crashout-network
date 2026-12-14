# Architecture

CRASHOUT is the shared identity, social, discovery, and coordination layer. It does not replace the backend or gameplay systems of Poker, SHYST, REALMS, RITUALS, DEGEN, or the future MMO.

Shared: auth identity, immutable Player ID, username/display name, friends, notifications, directory. Per destination: gameplay state, rules, currency, balances, purchases, stats, and entitlements unless an approved integration contract explicitly defines otherwise.

Current: Vite + React + TypeScript mobile-first directory, gated Supabase client wiring, initial relational schema/RLS.

Next gates: auth/recovery; server-side collision-safe Player ID provisioning; private admin bootstrap; social workflows; atomic per-game wallet functions; verified game adapters; shop, achievements, leaderboards, notifications and admin UI.
## NetwØrk account economy

See the [V0.1 economy architecture and operational runbook](NETWORK_ECONOMY_V01.md) and the [game event adapter contract](NETWORK_GAME_EVENTS_V1.md). The central service owns account CØIN, XP and cosmetic ownership, while destinations own gameplay outcomes.

## Application shell

`src/navigation.ts` defines the global navigation hierarchy, canonical paths, and redirects from the original hash links. `ApplicationShell` keeps header utilities, member REP, and destination navigation available across pages. The desktop sidebar stores its width and group preferences in the browser. On narrow viewports, the same navigation opens as a keyboard-accessible modal drawer.

The Hangout remains the home page. Messages uses the existing friends-only feed and its audience controls. The community bulletin, Side Quests, and Call Øuts are linked from The Hangout. The Game Library and sidebar use the registered destination catalog, and launches use the existing NetwØrk launch RPC.

The Rap Sheet, REP Progression, Street Cred, The Stash, and The Black Market have independent paths. The read-only REP catalog extends the economy configuration RPC with configured rank ranges and preview metadata for earned milestones. Member XP, unlocks, and equipped state come from the existing authenticated member RPC.
