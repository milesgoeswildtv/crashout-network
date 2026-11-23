# QA report

## 2026-11-23 release

| Check | Result |
|---|---|
| TypeScript, Vite production build, migration structure | Passed locally and in GitHub CI. |
| Dependency audit | Passed. npm reported zero vulnerabilities. |
| Clean database migration and authorization suite | Passed 100 pgTAP assertions across seven suites, including launch records, administration, public keys and OAuth audience isolation. |
| Edge Function checks | Passed the adapter authentication test and type checking of all three gateway functions. |
| Pages preview browser QA | Passed at Chromium viewport widths 320, 390, and 1440. Checked directory filtering and routing, sign-in and recovery dialogs, guest admin restriction, mobile navigation, and horizontal overflow. |
| Authenticated browser QA | Registration, player ID, sign-in, sign-out, restricted admin access and a recorded hub launch passed against CI's isolated Supabase stack. The admin scenario is included in the same release check. |
| Hosted Data API | Verified seven catalog entries, SHYST as the sole available destination, public announcement reads, and HTTP 401 for guest activity and the authenticated launch RPC. |
| Hosted Auth | Email registration and confirmation are configured. Discord's hosted OAuth redirect reached Discord. Production mailbox delivery and external provider round trips require test identities. |
| Lint | The repository has no lint command configured. |

The connected Supabase project has the release migrations. The Pages deploy tracks the merge revision of [PR #18](https://github.com/milesgoeswildtv/crashout-network/pull/18). See [Deployment](DEPLOYMENT.md).

Telegram's provider was absent in hosted Auth. Its controls are gated pending configuration. Gameplay telemetry and the other destination account exchanges await their owning applications. The previous local Docker attempt hit a registry throttle and insufficient storage. GitHub CI supplied the isolated database and browser runtime.
