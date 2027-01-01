-- Serialize by tournament, retain the wallet's per-member lock, and preserve each
-- registration's original receipt even when a whole bundle is replayed.
create function public.network_folded_event_reserve_batch_v1(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 event_id uuid:=(p->>'match')::uuid;
 request_id uuid:=(p->>'request')::uuid;
 g network_economy.folded_events;
 prior network_economy.folded_event_commands;
 item record;
 details jsonb:='{}'::jsonb;
 receipt jsonb;
begin
 if p->>'action' is distinct from 'reserve_batch' or event_id is null or request_id is null or
    jsonb_typeof(p->'entries') is distinct from 'array' or jsonb_array_length(p->'entries') not between 1 and 24
    or pg_column_size(p)>8192 then raise exception 'Invalid registration bundle'; end if;
 if exists(select from jsonb_array_elements(p->'entries') e where jsonb_typeof(e)<>'object'
    or e->>'member' is null or e->>'request' is null or (e->>'request')::uuid=request_id) or
    (select count(distinct (e->>'request')::uuid) from jsonb_array_elements(p->'entries') e)<>jsonb_array_length(p->'entries') or
    (select count(distinct (e->>'member')::uuid) from jsonb_array_elements(p->'entries') e)<>jsonb_array_length(p->'entries')
 then raise exception 'Registration bundle requires distinct accounts and command references'; end if;
 perform pg_advisory_xact_lock(hashtextextended('folded-event-request:'||request_id::text,0));
 select * into prior from network_economy.folded_event_commands where id=request_id;
 if found then
  if prior.payload<>p then raise exception 'Tournament request already used'; end if;
  return prior.receipt;
 end if;
 for item in select (e->>'request')::uuid id from jsonb_array_elements(p->'entries') e order by id loop
  perform pg_advisory_xact_lock(hashtextextended('folded-event-request:'||item.id::text,0));
 end loop;
 select * into g from network_economy.folded_events where id=event_id for update;
 if not found then raise exception 'Unknown CØIN tournament'; end if;
 if g.status<>'open' or clock_timestamp()>=g.join_deadline then
  raise exception 'Tournament entry changed or closed';
 end if;
 if (select count(*) from network_economy.folded_event_entries where event=event_id and refund is null)
      +jsonb_array_length(p->'entries')>g.capacity then
  raise exception 'Registration bundle exceeds the available seats';
 end if;
 -- A stable member lock order also allows competing bundles from different
 -- tournaments to share the spendable wallet without lock-order inversion.
 for item in select e->>'request' request,(e->>'member')::uuid member
   from jsonb_array_elements(p->'entries') e order by member
 loop
  begin
   perform public.network_folded_event_command_v1(jsonb_build_object('action','reserve','match',event_id,
    'request',item.request,'member',item.member,'quote',g.buy_in));
   details:=details||jsonb_build_object(item.request,jsonb_build_object('ok',true));
  exception when sqlstate 'P0001' then
   details:=details||jsonb_build_object(item.request,jsonb_build_object('ok',false,'error',sqlerrm));
  end;
 end loop;
 receipt:=network_economy.folded_event_receipt(g)||jsonb_build_object('results',details);
 insert into network_economy.folded_event_commands(id,event,payload,receipt) values(request_id,event_id,p,receipt);
 return receipt;
end $$;

-- Only the game adapter's incident workflow may request rollback of live play.
-- The ledger uses its own roster, including eliminated players, and refuses
-- to turn a completed payment into a refund.
create function public.network_folded_event_recovery_cancel_v1(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 event_id uuid:=(p->>'match')::uuid;
 request_id uuid:=(p->>'request')::uuid;
 incident_id uuid:=(p->>'incident')::uuid;
 g network_economy.folded_events;
 prior network_economy.folded_event_commands;
 entry network_economy.folded_event_entries;
 credit uuid;
 receipt jsonb;
begin
 if p->>'action' is distinct from 'recovery_cancel' or event_id is null or request_id is null or incident_id is null or
  coalesce((p->>'attempts')::int,0)<3 or length(coalesce(p->>'decision','')) not between 12 and 500
 then raise exception 'Verified recovery decision required'; end if;
 perform pg_advisory_xact_lock(hashtextextended('folded-event-request:'||request_id::text,0));
 select * into prior from network_economy.folded_event_commands where id=request_id;
 if found then
  if prior.payload<>p then raise exception 'Tournament request already used'; end if;
  return prior.receipt;
 end if;
 select * into g from network_economy.folded_events where id=event_id for update;
 if not found or g.status not in ('started','cancelled') or exists(
  select from network_economy.folded_event_entries where event=event_id and (place is not null or payout is not null)
 ) then raise exception 'Tournament is outside the recovery refund window'; end if;
 for entry in select e.* from network_economy.folded_event_entries e where event=event_id and refund is null order by member loop
  if not exists(select from public.wallet_ledger l join public.game_wallets w on w.id=l.wallet_id
    where l.id=entry.debit and l.delta=-g.buy_in and l.source='folded-event-buy-in'
      and l.reference_id=entry.id and w.user_id=entry.member and w.game_key is null)
  then raise exception 'Recovery escrow cannot be reconciled'; end if;
  credit:=network_economy.coin(entry.member,g.buy_in,'folded-event-refund',entry.id,'FØLDED tournament refund',entry.debit);
  update network_economy.folded_event_entries set refund=credit where id=entry.id;
 end loop;
 update network_economy.folded_events set status='cancelled',finalized_at=coalesce(finalized_at,now()) where id=event_id returning * into g;
 receipt:=network_economy.folded_event_receipt(g)||jsonb_build_object('incident',incident_id);
 insert into network_economy.folded_event_commands(id,event,payload,receipt) values(request_id,event_id,p,receipt);
 return receipt;
end $$;

revoke execute on function public.network_folded_event_reserve_batch_v1(jsonb), public.network_folded_event_recovery_cancel_v1(jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.network_folded_event_reserve_batch_v1(jsonb), public.network_folded_event_recovery_cancel_v1(jsonb)
 to service_role;
