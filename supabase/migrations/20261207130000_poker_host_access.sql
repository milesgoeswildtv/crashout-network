-- Paid hosting lives on the canonical Network account. Game wallets are independent.
create table public.poker_host_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','paid','expired','refunded')),
  checkout_id text unique,
  payment_intent text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.poker_host_orders enable row level security;
revoke all on public.poker_host_orders from public, anon, authenticated;
grant select on public.poker_host_orders to service_role;
create unique index poker_host_single_current_order on public.poker_host_orders(user_id)
  where status in ('pending','paid');

create function public.my_poker_host_access() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.poker_host_orders
    where user_id = auth.uid() and status = 'paid'
  )
$$;
revoke all on function public.my_poker_host_access() from public, anon;
grant execute on function public.my_poker_host_access() to authenticated;

create function public.prepare_poker_host_order(p_user uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare result public.poker_host_orders;
begin
  -- Serialize checkout and webhook transitions for this buyer.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text, 17));
  select * into result from public.poker_host_orders where user_id=p_user and status in ('pending','paid');
  if found then return pg_catalog.to_jsonb(result); end if;
  insert into public.poker_host_orders(user_id) values(p_user) returning * into result;
  return pg_catalog.to_jsonb(result);
end
$$;
revoke all on function public.prepare_poker_host_order(uuid) from public, anon, authenticated;
grant execute on function public.prepare_poker_host_order(uuid) to service_role;

create function public.update_poker_host_order(
  p_order uuid, p_user uuid, p_event text, p_checkout text default null, p_payment text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare current_order public.poker_host_orders;
declare next_status text;
begin
  if p_event not in ('checkout','paid','expired','refunded')
     or (p_event <> 'refunded' and p_checkout is null)
     or (p_event in ('paid','refunded') and p_payment is null) then
    raise exception 'Invalid PØker host order event';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text, 17));
  select * into current_order from public.poker_host_orders
    where id=p_order and user_id=p_user for update;
  if not found then return null; end if;
  if (p_checkout is not null and current_order.checkout_id is not null and current_order.checkout_id<>p_checkout)
     or (p_payment is not null and current_order.payment_intent is not null and current_order.payment_intent<>p_payment) then
    raise exception 'PØker host order does not match the payment';
  end if;
  next_status := case
    when current_order.status='refunded' then 'refunded'
    when p_event='refunded' then 'refunded'
    when p_event='paid' and current_order.status in ('pending','paid') then 'paid'
    when p_event='expired' and current_order.status='pending' then 'expired'
    else current_order.status
  end;
  update public.poker_host_orders
    set status=next_status, checkout_id=coalesce(checkout_id,p_checkout),
        payment_intent=coalesce(payment_intent,p_payment), updated_at=now()
    where id=p_order returning * into current_order;
  return pg_catalog.to_jsonb(current_order);
end
$$;
revoke all on function public.update_poker_host_order(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.update_poker_host_order(uuid,uuid,text,text,text) to service_role;
