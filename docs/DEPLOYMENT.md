# Deployment

The existing production hub is served from https://crashout-network.pages.dev by the Cloudflare Pages project `crashout-network`, tracking GitHub `main`. The Supabase project reference is `qcmfnkuyinhfdxnuvneb`. The Cloudflare account retains its current label. No new resources or paid services are required for this release.

1. Run GitHub CI against the proposed revision and review the Pages preview.
2. Compare hosted and repository migration history. Preview the pending migrations using the existing `deploy-supabase.yml` workflow with the apply option off.
3. Apply the additive migration and verify the catalog, grants and active integration against hosted Supabase.
4. Deploy through the Git-connected Pages project and verify the production commit and URL.
5. Exercise dashboard, account, directory, protected admin routes, and mobile navigation. Use a disposable account for authenticated smoke tests.

The Pages build needs `VITE_SUPABASE_URL` and a browser-safe `VITE_SUPABASE_ANON_KEY`. No adapter or service-role values should be placed in a `VITE_*` setting. The existing Pages project remains the rollback path. Restore the previous frontend deployment if necessary. The schema addition can remain in place during a frontend rollback.

The hosted signup policy allows Discord and Telegram. Production Pages builds set `VITE_TELEGRAM_AUTH_ENABLED=true` after the hosted Telegram provider accepted the registered callback. Keep the provider credentials in Supabase. See [social authentication cutover](SOCIAL_AUTH_CUTOVER.md).

The 2026-11-23 release applied `20261123034100_network_hub`, `20261123034515_support_publishable_guest_key`, and `20261123035214_support_hub_audience_claim_formats` through the connected Supabase API. GitHub’s hosted migration workflow returned `Invalid access token` for its stored `SUPABASE_ACCESS_TOKEN`. Update that repository secret before using the workflow for a future release.

The application release at `6b450d8` was verified on the established production Pages URL. Browser QA covered the public dashboard, directory, responsive navigation, and the SHYST handoff. The connected Supabase project recorded all three release migrations.

The 2026-12-02 visual release `f31f263` went live through the same Git-connected Pages project. It consists of frontend code and static artwork. The Pages rollback points to the previous application release. See the [visual release QA](QA_REPORT.md#2026-12-02-visual-release).

The Network hangout adds Supabase migration `20261202170031_network_hangout`, including a private clip bucket. Apply it before deploying the frontend. The production project records that migration. Cloudflare Pages served application revision `3309899`, which was verified at the public production URL. The previous Pages build can still run with these additive database changes. See [Network hangout QA](QA_REPORT.md#network-hangout-release).

## Asset 08 release

The approved Asset 08 release is live at https://crashout-network.pages.dev/. Cloudflare Pages deployment `7172d88b-b041-489e-8a92-1d9259a5fe43` serves application revision `9742502` from PR #33. The release changes the root presentation and retains `/oauth/consent` for destination authorization. Cloudflare Pages builds the application from GitHub `main`. It uses the existing Supabase project and the schema already deployed for the Network hangout.

The prior production Pages deployment is `57415a1e-c790-47fe-85b2-a0e7d53f5aba` at application revision `a955cc7`. It can be restored if a frontend rollback is needed. See the [Asset 08 integration record](ASSET08_PREVIEW.md).
