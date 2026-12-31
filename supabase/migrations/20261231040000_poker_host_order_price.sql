-- Keep the original amount for every order already issued, including old refunds.
alter table public.poker_host_orders
  add column amount_cents integer not null default 2500 check (amount_cents > 0);

create function public.prepare_poker_host_order_v2(p_user uuid, p_amount integer) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare result public.poker_host_orders;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text, 17));
  select * into result from public.poker_host_orders where user_id=p_user and status in ('pending','paid');
  if found then return pg_catalog.to_jsonb(result); end if;
  insert into public.poker_host_orders(user_id, amount_cents) values(p_user, p_amount) returning * into result;
  return pg_catalog.to_jsonb(result);
end
$$;
revoke all on function public.prepare_poker_host_order_v2(uuid,integer) from public, anon, authenticated;
grant execute on function public.prepare_poker_host_order_v2(uuid,integer) to service_role;
