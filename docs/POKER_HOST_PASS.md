# PØker permanent host access

The Network Shop exposes the PØker pass at `/#shop/poker`. A single USD $5 Stripe Checkout purchase enables customizable tournament hosting. The pass belongs to the signed-in Network Auth UUID. Tournament registration does not require a host pass. Standard CØIN tables and solo practice use the game’s existing entry flows.

The Network creates the Checkout Session server-side with fixed price, currency and quantity. Apply the order-price migration before deploying the checkout and webhook together. Existing orders retain their original amount for webhook processing and refunds. Before enabling the $5 checkout, reconcile any pending $25 order that has no Stripe session ID and no matching Stripe expiry webhook. An order and Stripe idempotency key are reused during an open checkout. Succeeded payments and full refunds are applied by the verified Stripe webhook. A redirect or a browser request cannot grant hosting. The buyer's wallet and cosmetic inventory are independent of the host-pass ledger. The authenticated buyer can read their own entitlement through `my_poker_host_access`.

## Test environment configuration

- Apply `20261207081611_poker_host_access.sql`, then serve `poker-host-checkout`, `poker-host-webhook` and `poker-host-access`. The checkout function verifies the Supabase access token itself. The webhook validates the Stripe signature. The game adapter function authenticates the existing Poker-specific credential digest.
- Configure `NETWORK_STRIPE_SECRET_KEY` and `NETWORK_STRIPE_POKER_WEBHOOK_SECRET` in the Network project. Set up Stripe events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired` and `charge.refunded` at the webhook endpoint. Use a test-mode key and signing secret with `NETWORK_STRIPE_MODE=test` in the isolated project. The default mode is live. Set `NETWORK_POKER_HOST_CHECKOUT_ENABLED=true` after verifying the registered Stripe endpoint and matching signing secret. The store keeps checkout unavailable until that setting and the credentials are present.
- Set `CRASHOUT_POKER_ADAPTER_KEY_SHA256` to the digest of the matching Poker Worker credential. Preserve the existing registered OAuth client and exact PØker callback. The default Checkout origin and return links target the Network Pages site. Set `NETWORK_SHOP_ORIGIN` to the approved Network preview origin for test checkout.
- In a configured test environment, verify pending, successful payment, duplicate webhook delivery, different-account denial and full refund. Confirm the Network checkout and Poker Worker use matching account IDs before any production enablement.

The local checks exercise SQL access controls and payment transitions, the signed Stripe webhook helper and the storefront.

## Production release record

Production Supabase recorded `20261207081611_poker_host_access` when the approved migration was applied through the Supabase connector. The repository uses that version so the next GitHub Actions deployment does not attempt to recreate the same objects. The GitHub Actions `SUPABASE_ACCESS_TOKEN` is a separate credential.

The three functions are deployed. The release smoke check confirmed that checkout reports `available: false`, unauthenticated entitlement requests return `401`, and the webhook returns `503` without a signing secret. Configure Stripe and verify fulfillment and hosting before merging the PØker production release.
