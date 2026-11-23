# Network social authentication cutover

The Network sign-up and sign-in screens use Discord and Telegram. Account settings manage connected social identities. Supabase provisions the Network profile after a supported OAuth signup. The database rejects other new user providers and the native token hook enforces social authentication while preserving destination OAuth audience isolation.

## Telegram activation

Register the Supabase callback with @BotFather using the Network's Telegram bot login settings. The callback URL is `https://qcmfnkuyinhfdxnuvneb.supabase.co/auth/v1/callback`. In hosted Supabase Authentication, add an OIDC provider named `custom:telegram` with issuer `https://oauth.telegram.org`, scopes `openid profile`, and email optional. Use the new bot login Client ID and Client Secret from @BotFather. The bot's game token and webhooks serve a separate purpose. Configure secrets directly in the service that uses them.

After a successful round trip, set `VITE_TELEGRAM_AUTH_ENABLED=true` for the Network Pages build. Verify a new Telegram signup, returning sign-in, and linking Telegram to a session already created via Discord. The interface reports pending setup until the provider is enabled.

## Guest Łist

Guest Łist is live via Discord servers running the bot and Telegram. The Network directs players to `https://guestlist.afterdarklabs.workers.dev` and labels the game as Guest Łist. The standalone access URL is distinct from the Network SSO registry. The public alias redirects to the Telegram Mini App Worker. Its current runtime configuration reports that Network sign-in is disabled.

The first destination cutover needs a verified OAuth client with the exact callback on the serving Worker, authorization code with PKCE, server-side ID token validation, and an atomic mapping from the Network subject to a fighter. Verify the entry point from both the hub and the game. Retire per-game website provider routes and dedicated secrets after the Network route works. Preserve bot interaction credentials and Telegram Mini App verification required for bot gameplay.
