# Network social authentication cutover

The Network sign-up and sign-in screens use Discord and Telegram. Account settings manage connected social identities. Supabase provisions the Network profile after a supported OAuth signup. The database rejects other new user providers and the native token hook enforces social authentication while preserving destination OAuth audience isolation.

## Telegram activation

In the Network bot’s @BotFather Login Widget settings, save the origin `https://crashout-network.pages.dev` and callback `https://qcmfnkuyinhfdxnuvneb.supabase.co/auth/v1/callback` as Allowed URLs. In hosted Supabase Auth, register `custom:telegram` with issuer `https://oauth.telegram.org`, scopes `openid profile`, PKCE enabled, and email optional. Store the Login Widget Client ID and Client Secret only in Supabase.

Set `VITE_TELEGRAM_AUTH_ENABLED=true` in production Cloudflare Pages and rebuild once Telegram accepts the callback. Production deployment `b2d00c5a-4b34-46f9-b87a-1da21b2eecb5` enabled the control on 2026-12-02. Hosted verification reached the Telegram authorization screen with the registered callback. Completing a first signup, returning sign-in, and linking a Telegram identity from an existing Discord session requires a Telegram account.

## Guest Łist

Guest Łist is live via Discord servers running the bot and Telegram. The Network directs players to `https://guestlist.afterdarklabs.workers.dev` and labels the game as Guest Łist. The standalone access URL is distinct from the Network SSO registry. The public alias redirects to the Telegram Mini App Worker. Its current runtime configuration reports that Network sign-in is disabled.

The first destination cutover needs a verified OAuth client with the exact callback on the serving Worker, authorization code with PKCE, server-side ID token validation, and an atomic mapping from the Network subject to a fighter. Verify the entry point from both the hub and the game. Retire per-game website provider routes and dedicated secrets after the Network route works. Preserve bot interaction credentials and Telegram Mini App verification required for bot gameplay.

## Verification and repository state

Hosted Supabase recorded migration `20261123191924_social_accounts_and_guest_list`. The hosted API rejected direct email registration. The public directory returned Guest Łist as available with standalone access. Discord's hosted authorization start redirected to Discord. The hosted Telegram provider now serves the authorization screen after the callback is accepted.

The [Guest Łist Worker draft](https://github.com/milesgoeswildtv/Crashout-Guest-List/pull/5) replaces web Discord authentication with the Network OAuth code exchange. Its signed-token fixture tests cover first-time and returning fighter sessions, PKCE, state, nonce, audience, and replay. Telegram in-bot session verification remains part of the game. The Worker draft still needs OAuth client registration, Worker deployment configuration, and a hosted round trip.
