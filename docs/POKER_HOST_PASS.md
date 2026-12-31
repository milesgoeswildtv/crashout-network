# FØLDED Tournament License

Members add the one-time $5 USD Tournament License at `https://crashout.games/exchange/poker` and use the cart in the upper right to open Stripe Checkout. The Buy Tournament License link in FØLDED opens the same page. Stripe returns buyers to Exchange, where they can see payment confirmation and go back to the tournament lobby. An account can join tournaments without a license.

The license belongs to the signed-in NetwØrk account. The checkout function validates the configured Stripe Price and opens a fixed-quantity session. The order stores its price and return origin for idempotent retries. Existing orders keep their original amount for payment and refund processing. A verified Stripe webhook applies payments and full refunds. The payment return page reads the buyer’s confirmed entitlement through `my_poker_host_access`. FØLDED checks the same account through its game adapter. Standard CØIN tables and cosmetic purchases use their existing flows.

## Live configuration

1. Apply the NetwØrk migrations, including `20261231050000_poker_host_stripe_price.sql`, before deploying the checkout function.
2. In Stripe Live mode, add these events to the NetwØrk webhook endpoint at `https://qcmfnkuyinhfdxnuvneb.supabase.co/functions/v1/poker-host-webhook`.
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `checkout.session.expired`
   - `charge.refunded`
3. Save the Live API key as `NETWORK_STRIPE_SECRET_KEY` and the endpoint signing secret as `NETWORK_STRIPE_POKER_WEBHOOK_SECRET` in the [production Edge Function secrets](https://supabase.com/dashboard/project/qcmfnkuyinhfdxnuvneb/functions/secrets). A restricted API key needs Prices read and Checkout Sessions write permissions. The API key and webhook secret must come from the same Stripe account.
4. Live mode uses Price `price_1UsoMP3QTFSC6caBnKmS0xlu` by default and returns buyers to `https://crashout.games`. Use `NETWORK_STRIPE_POKER_PRICE_ID` to override the default if the live offer changes. Reconcile any earlier pending order without a recorded Stripe session after checking its Stripe payment and expiry history.
5. Before opening checkout, run **Deploy Supabase migrations** from `main` with `poker_checkout=verify`. It creates and expires an unpaid session using the configured key. Match the check ID in the workflow output to the webhook’s successful delivery log. Run with `poker_checkout=enable` after verification to open the $5 offer.

## Staging configuration

The dedicated NetwØrk staging project defaults to Stripe Test mode and the dedicated staging Pages origin. Set `NETWORK_STRIPE_POKER_PRICE_ID` to an active $5 USD one-time Test price. Register the same Stripe events at `https://ehoiimqjovoecqjgpksl.supabase.co/functions/v1/poker-host-webhook` and store the Test API key and that endpoint’s signing secret in the [staging Edge Function secrets](https://supabase.com/dashboard/project/ehoiimqjovoecqjgpksl/functions/secrets). Set the checkout flag in staging after configuring the endpoint.

Verify that cancellation preserves the cart, a paid order unlocks hosting on the purchasing account, duplicate webhook deliveries are safe, another account cannot host, and a full refund revokes hosting. Use the NetwØrk OAuth client and FØLDED Worker connected to the same staging project.

Supabase recorded the checkout migration as `20261231191226_poker_host_stripe_price` in the dedicated staging project. Production uses the repository migration version.
