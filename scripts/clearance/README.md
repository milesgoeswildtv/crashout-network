# FØLDED hosted certification runner

The runner accepts only the dedicated FØLDED staging Worker, NetwØrk staging Pages site, Supabase staging project `ehoiimqjovoecqjgpksl`, and the two candidate deployment markers from the same CI run. The workload uses real OAuth game sessions, staging wallets, real game actions and WebSockets. Node 24 uses the configured proxy for the HTTPS requests and WebSocket handshakes. No production target is configurable. The capacity command requires a ramp to the full 1,120-socket target to record a pass.

## Prerequisites

- Restore `SUPABASE_ACCESS_TOKEN` on GitHub under **milesgoeswildtv/crashout-network → Settings → Environments → staging → Environment secrets**. The connection must be able to administer the dedicated staging Supabase project. Rerun **Verify FØLDED staging release** on `ops/folded-staging`. Its staging preparation rotates the Worker adapter key and applies the corresponding hash only on the staging Edge functions. Confirm the paired deployment markers and the signed-in wallet test after the rerun.
- In the same GitHub staging environment, set `FOLDED_OPERATIONS_SECRET` to a distinct random value of at least 32 characters. Store that same value on the runner. The provisioning workflow deploys it to the staging Worker. The runner also needs the staging project's service-role key, its publishable key and, for fixture preparation only, the staging Management API token. Fetch these through the authorized project owner and place them in a private runner credential store.
- Approve the staging ramp of 2, 5, 10 and 20 maximum-capacity tournaments alongside 2, 5, 10 and 15 eight-seat casual tables, respectively. Record the Cloudflare and Supabase capacity approval, permitted requests in flight, approved fixture balances, and a separate 24-hour steady-state workload. The target is 1,120 simultaneous sockets. The staging PostgreSQL setting observed during preparation allows 60 connections. The hosted load owner must check the real pool, Edge calls, plan quotas, and alerting before approving the ramp.
- The capacity workflow can use the staging GitHub Actions runner. For the follow-up soak, use a Linux Node 24 host that stays up for at least 26 hours, with systemd, `flock`, persistent disk, and outbound HTTPS and WSS to the staging services. Keep the staging deployment frozen during the soak. Run only one clearance process at a time. Preserve the run directory after an interruption.

An approval file must record an actual operator decision. Supply `project`, `approvalReference`, `maxTournaments`, `maxTables`, `maxSockets`, `maxRequestsInFlight`, `initialCoinPerFixture`, and `soak` with `seconds: 86400`, `tournaments`, and `tables`. No sample approval is supplied. The staged driver caps the ramp at 20 tournaments, 15 casual tables, and 1,120 connections.

## Runner installation and operation

1. On the durable host, check out the operations scripts at `/opt/folded-clearance`. Check out FØLDED `dec49585b78f088cecf5b3284761526b04542276` and NetwØrk `280bd94440b4bef2f6e7131caa66c0d3f0b9a602` separately and run `npm ci` in both checkouts. The runner loads the candidate's pinned WebSocket library and Supabase SDK.
2. Create an unprivileged `folded-clearance` system user and group. Store the following variables in `/etc/folded-clearance/runner.env` with owner `root:folded-clearance` and mode `0640`. Match the staging GitHub and Worker secret. Store the Management token only in the process that provisions the pool.

   ```dotenv
   FOLDED_CANDIDATE_PATH=/opt/folded-candidate
   FOLDED_NETWORK_CANDIDATE_PATH=/opt/network-candidate
   FOLDED_LOAD_APPROVAL_FILE=/etc/folded-clearance/staging-approval.json
   FOLDED_STAGING_FIXTURES_FILE=/var/lib/folded-clearance/oauth-fixtures.json
   FOLDED_STAGING_SERVICE_ROLE_KEY=
   FOLDED_STAGING_PUBLISHABLE_KEY=
   FOLDED_OPERATIONS_SECRET=
   FOLDED_FAILURE_WEBHOOK=
   ```

   Set `FOLDED_FAILURE_WEBHOOK` to the HTTPS channel the operator authorizes for failure alerts. The failure unit also records the alert in journald. Keep both credentials and fixtures out of Git, CI artifacts, and chat.

3. With the runner variables and `SUPABASE_ACCESS_TOKEN` loaded from the private credential store, run `node scripts/clearance/prepare-pool.mjs 1120` as the runner user after the full ramp is approved. It creates staged Auth identities, test wallets and game sessions. It seeds only the seats used as gameplay hosts with synthetic license orders. Those orders are excluded from payment certification. The private fixture manifest updates after each successful login. If the Auth provider returns HTTP 429, wait for the documented cooldown before resuming from that file.
4. Install `folded-clearance@.service` and `folded-clearance-alert@.service` from this directory into `/etc/systemd/system/`. Run `sudo systemctl daemon-reload`. Run the Node preflight with the same protected settings by invoking `node scripts/clearance/hosted-workload.mjs preflight /var/lib/folded-clearance/preflight` as the runner user. Verify both releases, the ledger baseline, and the operations route. Verify the alert destination from the operator's staging account before starting a run.
5. With enough prepared sessions, `node scripts/clearance/hosted-workload.mjs pilot OUTPUT_DIR [PILOT_TOURNAMENTS]` runs one hosted level independently. The default is 2 tournaments and 2 tables with 116 sessions. The full gate still uses `sudo systemctl start folded-clearance@capacity`. Read `sudo journalctl -f -u folded-clearance@capacity` and `/var/lib/folded-clearance/latest-capacity/hosted-result.json`. Capture Cloudflare Worker and Durable Object CPU, errors and connection telemetry, plus Supabase database, connection pool and Edge latency, against the timestamped waves. The report records misses against the registration latency objectives and retains the measured capacity. After a full pass, schedule the follow-up `sudo systemctl start folded-clearance@soak`. The systemd service continues unattended when the calling shell disconnects.
6. Preserve `hosted-result.json`, `hosted-events.jsonl`, `controller.log`, `driver.log`, service journals and platform metrics. The runner stops on a reconciliation difference, timed-out wave, request failure, interrupted sampling or a changed deployment marker. The wrapper watches an independent heartbeat and stops a stalled process. It does not restart automatically. If interrupted, reconcile and resolve the open test games, archive the failed run and start a new continuous 24-hour attempt.

## Stripe Test Mode completion

In Stripe, create or open a dedicated sandbox and add a one-time $5 USD price. Configure its webhook destination (using the sandbox signing secret) at `https://ehoiimqjovoecqjgpksl.supabase.co/functions/v1/poker-host-webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired` and `charge.refunded`. Under the staging Supabase Edge Function secrets, set `NETWORK_STRIPE_MODE=test`, `NETWORK_POKER_HOST_CHECKOUT_ENABLED=true`, `NETWORK_STRIPE_POKER_PRICE_ID`, `NETWORK_STRIPE_SECRET_KEY` and `NETWORK_STRIPE_POKER_WEBHOOK_SECRET`. A restricted test-mode key needs the permissions used by the candidate checkout and session reconciliation. Keep the key and signing secret in the platform secret store.

Use a new staging account with no synthetic license orders. On staging Pages, open `/exchange/poker`, purchase the license through Stripe-hosted Checkout using a documented Stripe test payment method, and verify the signed webhook persisted exactly one paid $5 entitlement. Check the purchase returns to staging Pages and the same signed-in staging FØLDED account gains hosting access. Check a retried webhook and a canceled checkout, and compare the authoritative wallet before and after. Record the test Checkout session and webhook delivery IDs without including payment data, cookies or secret values. [Stripe testing documentation](https://docs.stripe.com/testing)
