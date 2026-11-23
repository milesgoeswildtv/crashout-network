# Database schema

Supabase Postgres is authoritative. The migration folder contains the complete ordered schema.

| Records | Ownership |
|---|---|
| `auth.users`, `profiles`, `user_roles` | Supabase Auth and provisioning trigger. The UUID identifies the account and the permanent six-character Player ID is player-facing. |
| `games`, `destination_integrations`, `game_links`, `destination_link_sessions` | Verified adapter integration state, destination accounts and short-lived linking sessions. |
| `network_destinations`, `network_destination_catalog_v1` | Discovery metadata and computed visibility. Catalog slug is a text key. A game mapping is optional and unique. |
| `network_destination_visits` | Owner-readable counters keyed by account and catalog slug, written by the launch RPC. |
| `network_announcements` | Public active notices with audited publish and withdrawal operations. |
| `friendships`, `notifications`, `player_reports`, `audit_log` | Social actions, private notifications, moderation and administrative history. |
| Achievement definitions, progress and events | Trusted, idempotent progression ingestion. |
| Wallets, ledger, shop catalog, receipts and inventory | Destination-owned economies isolated by game and currency. |

RLS and grants enforce visibility. Auth deletion cascades to owned launch records. Preserve slugs for historical activity, and disable obsolete entries. Read [Security model](SECURITY_MODEL.md) for trust boundaries.
