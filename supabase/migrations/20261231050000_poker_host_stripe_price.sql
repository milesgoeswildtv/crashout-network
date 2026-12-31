-- Reuse the same Stripe request parameters if the first checkout call times out.
alter table public.poker_host_orders
  add column stripe_price_id text,
  add column stripe_shop_origin text;

create function public.prepare_poker_host_order_v3(p_user uuid, p_amount integer, p_price text, p_origin text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare result public.poker_host_orders;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text, 17));
  select * into result from public.poker_host_orders where user_id=p_user and status in ('pending','paid');
  if found then return pg_catalog.to_jsonb(result); end if;
  insert into public.poker_host_orders(user_id, amount_cents, stripe_price_id, stripe_shop_origin)
    values(p_user, p_amount, p_price, p_origin) returning * into result;
  return pg_catalog.to_jsonb(result);
end
$$;
revoke all on function public.prepare_poker_host_order_v3(uuid,integer,text,text) from public, anon, authenticated;
grant execute on function public.prepare_poker_host_order_v3(uuid,integer,text,text) to service_role;
