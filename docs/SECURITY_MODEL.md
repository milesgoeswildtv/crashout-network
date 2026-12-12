# Security model

Supabase Auth handles provider verification, PKCE, session issuance and refresh. The signup trigger and token hook enforce Discord or Telegram identity, and the provider configuration controls availability. Supabase Auth applies production rate limits, JWT expiry and refresh revocation. Existing browser sessions use expiring access tokens. Refresh revocation takes effect on renewal and already issued access tokens can remain valid until expiry.

The network uses server-checked player, moderator, admin, and superadmin roles. Moderators use scoped moderation RPCs. Admins and superadmins manage the hub catalog and announcement lifecycle. Only superadmins can assign supported lower roles. The database checks privileges for every write and records administrative changes in the audit log.

Hub read tables use RLS with restrictive token-audience policies. The discovery view is security invoker. Mutation functions restrict execution to authenticated callers and check the hub token audience. Third-party OAuth access tokens use a privilege-free database role. Only browser-safe Supabase keys go into Vite or Pages build variables.

Hub availability controls its own launch surface. Third-party authentication and access enforcement run at each destination. Launch counters describe hub activity and do not grant progression or game rewards.

See [Security implementation notes](SECURITY.md) and [Administrator bootstrap](ADMIN_BOOTSTRAP.md).

The guest audience policy accepts Supabase’s database `anon` role with no user subject or client ID. Legacy public project keys retain their original claim check. Signed-in requests continue to require the exact hub audience as a string or a singleton array.


The account economy extends the existing wallet, ledger, product, purchase and ownership tables. A dedicated account scope distinguishes CØIN from destination balances. The economy schema denies browser access and grants narrow RPC entry points with explicit membership or admin checks. Gameplay adapters authenticate with a destination-bound credential. The ingestion RPC is service-role only. The [economy runbook](NETWORK_ECONOMY_V01.md) describes the transaction and deployment boundaries.
