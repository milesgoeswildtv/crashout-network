-- This read-only snapshot exposes counts and totals, never account or event identifiers.
create function public.network_folded_tournament_reconcile_v1() returns jsonb
language sql stable security definer set search_path='' as $$
 with events as (
  select id,status,buy_in,join_deadline from network_economy.folded_events
  where status in ('open','started') or finalized_at >= now()-interval '24 hours'
 ), balances as (
  select g.id,g.status,g.join_deadline,
   case when g.status in ('open','started') then
    g.buy_in::bigint * count(e.id) filter(where e.refund is null) else 0 end as expected,
   coalesce(sum(-d.delta-coalesce(r.delta,0)-coalesce(p.delta,0)),0) as outstanding,
   count(e.id) filter(where
    d.delta is distinct from -g.buy_in::bigint or d.source is distinct from 'folded-event-buy-in'
    or d.reference_id is distinct from e.id or dw.user_id is distinct from e.member or dw.game_key is not null
    or dw.currency_code is distinct from 'COIN'
    or (e.refund is not null and (r.delta is distinct from g.buy_in::bigint
      or r.source is distinct from 'folded-event-refund' or r.reference_id is distinct from e.id
      or r.wallet_id is distinct from d.wallet_id))
    or (e.payout is not null and (p.delta is distinct from e.prize
      or p.source is distinct from 'folded-event-payout' or p.reference_id is distinct from e.id
      or p.wallet_id is distinct from d.wallet_id))
    or (e.refund is null and g.status='cancelled')
    or (e.refund is null and (e.place is not null) is distinct from (g.status='settled'))
   ) as invalid_entries
  from events g
  left join network_economy.folded_event_entries e on e.event=g.id
  left join public.wallet_ledger d on d.id=e.debit
  left join public.wallet_ledger r on r.id=e.refund
  left join public.wallet_ledger p on p.id=e.payout
  left join public.game_wallets dw on dw.id=d.wallet_id
  group by g.id,g.status,g.join_deadline,g.buy_in
 )
 select jsonb_build_object(
  'scope','active and finalized in the past 24 hours','checked_events',count(*),
  'open',count(*) filter(where status='open'),'started',count(*) filter(where status='started'),
  'overdue_lobbies',count(*) filter(where status='open' and join_deadline<now()-interval '5 minutes'),
  'expected_escrow',coalesce(sum(expected),0),'ledger_escrow',coalesce(sum(outstanding),0),
  'unreconciled_events',count(*) filter(where outstanding<>expected or invalid_entries>0),
  'invalid_entries',coalesce(sum(invalid_entries),0),
  'negative_wallets',(select count(*) from public.game_wallets where game_key is null and currency_code='COIN' and balance<0)
 ) from balances
$$;
revoke execute on function public.network_folded_tournament_reconcile_v1() from public,anon,authenticated;
grant execute on function public.network_folded_tournament_reconcile_v1() to service_role;
