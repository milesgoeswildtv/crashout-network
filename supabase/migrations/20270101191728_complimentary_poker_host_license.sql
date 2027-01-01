-- A complimentary license settles at zero and never represents a Stripe payment.
-- It uses the existing entitlement and one-current-order rules.
alter table public.poker_host_orders
  add column complimentary_reason text,
  drop constraint poker_host_orders_amount_cents_check,
  add constraint poker_host_orders_amount_cents_check check (
    (amount_cents > 0 and complimentary_reason is null)
    or (
      amount_cents = 0
      and complimentary_reason is not null
      and char_length(trim(complimentary_reason)) between 1 and 500
      and status = 'paid'
      and checkout_id is null
      and payment_intent is null
      and stripe_price_id is null
      and stripe_shop_origin is null
    )
  );
