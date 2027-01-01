-- The game adapter submits locked terms and authoritative ranked identities.
-- All debits, reversals and prizes use the shared NetwØrk wallet and ledger.
create table network_economy.folded_events (
 id uuid primary key,
 host uuid not null references public.profiles(id),
 buy_in integer not null check (buy_in between 100 and 10000),
 capacity integer not null check (capacity between 2 and 50),
 shares integer[] not null,
 status text not null default 'open' check (status in ('open','started','settled','cancelled')),
 created_at timestamptz not null default now(),
 join_deadline timestamptz not null default clock_timestamp()+interval '30 minutes',
 finalized_at timestamptz,
 check ((status in ('cancelled','settled'))=(finalized_at is not null))
);
create table network_economy.folded_event_entries (
 id uuid primary key,
 event uuid not null references network_economy.folded_events(id),
 member uuid not null references public.profiles(id),
 debit uuid not null unique references public.wallet_ledger(id),
 refund uuid unique references public.wallet_ledger(id),
 payout uuid unique references public.wallet_ledger(id),
 place integer check(place between 1 and 50),
 prize bigint not null default 0 check(prize>=0),
 check(refund is null or (place is null and payout is null)),
 check((prize>0)=(payout is not null)),
 unique(event,place)
);
create unique index folded_event_active_entry on network_economy.folded_event_entries(event,member) where refund is null;
create table network_economy.folded_event_commands (
 id uuid primary key,
 event uuid not null references network_economy.folded_events(id),
 payload jsonb not null,
 receipt jsonb not null,
 created_at timestamptz not null default now()
);
alter table network_economy.folded_events enable row level security;
alter table network_economy.folded_event_entries enable row level security;
alter table network_economy.folded_event_commands enable row level security;
revoke all on network_economy.folded_events,network_economy.folded_event_entries,network_economy.folded_event_commands
 from public,anon,authenticated;

create function network_economy.folded_event_prizes(p_pot bigint,p_shares integer[])
returns table(place bigint, amount bigint)
language sql immutable strict set search_path='' as $$
 with amounts as (
  select n, p_pot*share/10000 base, p_pot*share%10000 remainder
  from unnest(p_shares) with ordinality as s(share,n)
 ), ordered as (
  select *,row_number() over(order by remainder desc,n) priority,sum(base) over() allocated from amounts
 )
 select n,base+case when priority<=p_pot-allocated then 1 else 0 end from ordered order by n
$$;

create function network_economy.folded_event_valid(p_buy integer,p_count integer,p_shares integer[])
returns boolean language sql immutable strict set search_path='' as $$
 select p_count>=greatest(2,cardinality(p_shares)) and
  coalesce((select bool_and(amount>0 and (place<>1 or amount>p_buy))
   from network_economy.folded_event_prizes(p_buy::bigint*p_count,p_shares)),false)
$$;

create function network_economy.folded_event_receipt(g network_economy.folded_events)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('status',g.status,'join_deadline',g.join_deadline,'registered',count(*) filter(where e.refund is null),
  'pool',g.buy_in::bigint * count(*) filter(where e.refund is null),
  'awards',coalesce(jsonb_agg(jsonb_build_object('place',e.place,'amount',e.prize)
   order by e.place) filter(where e.place is not null),'[]'::jsonb))
 from network_economy.folded_event_entries e where e.event=g.id
$$;

create function public.network_folded_event_command_v1(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 cmd text:=p->>'action';
 event_id uuid:=(p->>'match')::uuid;
 request_id uuid:=(p->>'request')::uuid;
 actor uuid:=(p->>'member')::uuid;
 g network_economy.folded_events;
 old network_economy.folded_event_commands;
 entry network_economy.folded_event_entries;
 buy integer;
 cap integer;
 shares integer[];
 num integer;
 roster jsonb;
 receipt jsonb;
 credit uuid;
 pot bigint;
begin
 if event_id is null or request_id is null or cmd is null or
    cmd not in ('open','reserve','withdraw','start','settle','cancel') or pg_column_size(p)>8192
 then raise exception 'Invalid tournament command'; end if;
 perform pg_advisory_xact_lock(hashtextextended('folded-event-request:'||request_id::text,0));
 select * into old from network_economy.folded_event_commands where id=request_id;
 if found then
  if old.payload<>p then raise exception 'Tournament request already used'; end if;
  return old.receipt;
 end if;
 if cmd in ('open','reserve','start') then
  perform network_economy.require_enabled();
  if not (network_economy.coin_config()).folded_enabled or not exists(
    select from network_economy.sources where destination='poker' and enabled
  ) then raise exception 'CØIN tournaments are unavailable'; end if;
 end if;
 if cmd='open' then
  buy:=(p->>'buy_in')::integer;
  cap:=(p->>'capacity')::integer;
  if actor is null or buy is null or buy not between 100 and 10000 or
     cap is null or cap not between 2 and 50 or jsonb_typeof(p->'shares') is distinct from 'array' or
     jsonb_array_length(p->'shares') not between 1 and cap
  then raise exception 'Invalid tournament terms'; end if;
  if not exists(select from public.poker_host_orders where user_id=actor and status='paid')
  then raise exception 'Tournament hosting requires a license'; end if;
  select array_agg(value::integer order by ord) into shares
  from jsonb_array_elements_text(p->'shares') with ordinality s(value,ord);
  if exists(select from unnest(shares) with ordinality s(share,n)
    where share is null or share<=0 or share>10000 or (n>1 and share>shares[(n-1)::integer])) or
    (select sum(share) from unnest(shares) s(share))<>10000 or
    not network_economy.folded_event_valid(buy,cap,shares)
  then raise exception 'Invalid tournament prize distribution'; end if;
  insert into network_economy.folded_events(id,host,buy_in,capacity,shares) values(event_id,actor,buy,cap,shares)
   on conflict(id) do nothing;
 end if;
 select * into g from network_economy.folded_events where id=event_id for update;
 if not found then raise exception 'Unknown CØIN tournament'; end if;
 select count(*),coalesce(jsonb_agg(member),'[]'::jsonb) into num,roster
  from network_economy.folded_event_entries where event=event_id and refund is null;
 case cmd
 when 'open' then
  if (g.host,g.buy_in,g.capacity,g.shares) is distinct from (actor,buy,cap,shares)
  then raise exception 'Tournament terms already locked'; end if;
  -- Opening and funding the host are one atomic effect.
  if g.status='open' and num=0 then
   credit:=network_economy.coin(actor,-g.buy_in,'folded-event-buy-in',request_id,'FØLDED tournament buy-in');
   insert into network_economy.folded_event_entries(id,event,member,debit) values(request_id,event_id,actor,credit);
  end if;
 when 'reserve' then
  if g.status<>'open' or clock_timestamp()>=g.join_deadline or (p->>'quote')::integer is distinct from g.buy_in then raise exception 'Tournament entry changed or closed'; end if;
  if actor is null or not exists(select from public.profiles where id=actor) then raise exception 'Verified member required'; end if;
  if not exists(select from network_economy.folded_event_entries where event=event_id and member=actor and refund is null) then
   if num>=g.capacity then raise exception 'Tournament is full'; end if;
   credit:=network_economy.coin(actor,-g.buy_in,'folded-event-buy-in',request_id,'FØLDED tournament buy-in');
   insert into network_economy.folded_event_entries(id,event,member,debit) values(request_id,event_id,actor,credit);
  end if;
 when 'withdraw' then
  if g.status<>'open' or actor=g.host then raise exception 'This registration cannot be withdrawn'; end if;
  select * into entry from network_economy.folded_event_entries where event=event_id and member=actor and refund is null;
  if found then
   credit:=network_economy.coin(actor,g.buy_in,'folded-event-refund',entry.id,'FØLDED tournament refund',entry.debit);
   update network_economy.folded_event_entries set refund=credit where id=entry.id;
  end if;
 when 'start' then
  if g.status not in ('open','started') or (g.status='open' and clock_timestamp()>=g.join_deadline) or
     not network_economy.folded_event_valid(g.buy_in,num,g.shares) or
     jsonb_typeof(p->'players') is distinct from 'array' or jsonb_array_length(p->'players')<>num or not (p->'players' @> roster)
  then raise exception 'Funded roster does not support the locked payout plan'; end if;
  update network_economy.folded_events set status='started' where id=event_id returning * into g;
 when 'cancel' then
  if g.status not in ('open','cancelled') then raise exception 'A started CØIN tournament requires recovery'; end if;
  for entry in select * from network_economy.folded_event_entries where event=event_id and refund is null order by member loop
   credit:=network_economy.coin(entry.member,g.buy_in,'folded-event-refund',entry.id,'FØLDED tournament refund',entry.debit);
   update network_economy.folded_event_entries set refund=credit where id=entry.id;
  end loop;
  update network_economy.folded_events set status='cancelled',finalized_at=coalesce(finalized_at,now()) where id=event_id returning * into g;
 when 'settle' then
  if g.status not in ('started','settled') or not network_economy.folded_event_valid(g.buy_in,num,g.shares) or
     jsonb_typeof(p->'players') is distinct from 'array' or jsonb_array_length(p->'players')<>num or not (p->'players' @> roster)
  then raise exception 'Final standings do not match the funded roster'; end if;
  if g.status='settled' and exists(
   select from jsonb_array_elements_text(p->'players') with ordinality r(member,place)
    join network_economy.folded_event_entries e on e.event=event_id and e.member=r.member::uuid and e.refund is null
    where e.place is distinct from r.place
  ) then raise exception 'Verified standings were already finalized'; end if;
  if g.status='started' then
   select coalesce(-sum(l.delta),0) into pot
    from network_economy.folded_event_entries e join public.wallet_ledger l on l.id=e.debit
    join public.game_wallets w on w.id=l.wallet_id and w.user_id=e.member and w.game_key is null
    where e.event=event_id and e.refund is null and l.source='folded-event-buy-in' and l.reference_id=e.id;
   if pot<>g.buy_in::bigint*num or pot<>(select sum(amount) from network_economy.folded_event_prizes(pot,g.shares))
   then raise exception 'Tournament escrow cannot be reconciled'; end if;
   for entry in select * from network_economy.folded_event_entries where event=event_id and refund is null order by member loop
    select ord::integer into entry.place from jsonb_array_elements_text(p->'players') with ordinality r(member,ord)
      where member=entry.member::text;
    select amount into entry.prize from network_economy.folded_event_prizes(pot,g.shares) where place=entry.place;
    entry.prize:=coalesce(entry.prize,0);
    credit:=network_economy.coin(entry.member,entry.prize,'folded-event-payout',entry.id,'FØLDED tournament prize');
    update network_economy.folded_event_entries set payout=credit,place=entry.place,prize=entry.prize where id=entry.id;
   end loop;
   update network_economy.folded_events set status='settled',finalized_at=now() where id=event_id returning * into g;
  end if;
 end case;
 receipt:=network_economy.folded_event_receipt(g);
 insert into network_economy.folded_event_commands(id,event,payload,receipt) values(request_id,event_id,p,receipt);
 return receipt;
end $$;
revoke execute on function public.network_folded_event_command_v1(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.network_folded_event_command_v1(jsonb) to service_role;
