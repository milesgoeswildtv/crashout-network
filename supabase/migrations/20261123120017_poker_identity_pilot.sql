-- Verify the real Poker account claim while the public directory remains closed.
-- Only the database operator can approve a specific pair. The gateway still
-- authenticates the adapter and validates the OIDC token before calling this RPC.
create schema if not exists destination_verification;
revoke all on schema destination_verification from public, anon, authenticated, service_role;

create table destination_verification.poker_identity_pilots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  external_player_id text not null unique
    check (external_player_id = btrim(external_player_id) and char_length(external_player_id) between 1 and 200),
  approved_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null,
  check (expires_at > approved_at and expires_at <= approved_at + interval '24 hours')
);

alter table destination_verification.poker_identity_pilots enable row level security;
revoke all on table destination_verification.poker_identity_pilots from public, anon, authenticated, service_role;

create or replace function public.claim_destination_identity(
  p_game_key public.game_key,
  p_crashout_user_id uuid,
  p_external_player_id text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_by_user public.game_links%rowtype;
  existing_by_player public.game_links%rowtype;
  created_link public.game_links%rowtype;
  registry public.destination_integrations%rowtype;
  is_pilot boolean := false;
begin
  if p_external_player_id is null
     or length(btrim(p_external_player_id)) = 0
     or length(p_external_player_id) > 200 then
    raise exception 'Invalid destination player identity' using errcode='22023';
  end if;

  select * into registry from public.destination_integrations
    where game_key = p_game_key for share;
  if not found then
    raise exception 'Destination is not ready for identity claims' using errcode='55000';
  end if;

  if not registry.enabled or registry.integration_state <> 'ready' then
    if p_game_key <> 'poker' or registry.enabled or registry.integration_state <> 'adapter_required' then
      raise exception 'Destination is not ready for identity claims' using errcode='55000';
    end if;

    perform 1 from destination_verification.poker_identity_pilots
      where user_id = p_crashout_user_id
        and external_player_id = btrim(p_external_player_id)
        and expires_at > statement_timestamp()
      for share;

    if not found then
      raise exception 'Destination is not ready for identity claims' using errcode='55000';
    end if;
    is_pilot := true;
  end if;

  -- Serialize claims for this destination and both identities.
  perform pg_advisory_xact_lock(hashtextextended(p_game_key::text || ':' || p_crashout_user_id::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_game_key::text || ':' || btrim(p_external_player_id), 0));

  select * into existing_by_user from public.game_links
    where game_key = p_game_key and user_id = p_crashout_user_id;
  select * into existing_by_player from public.game_links
    where game_key = p_game_key and external_player_id = btrim(p_external_player_id);

  if existing_by_user.id is not null or existing_by_player.id is not null then
    if existing_by_user.id is not null
       and existing_by_player.id is not null
       and existing_by_user.id = existing_by_player.id then
      return jsonb_build_object('ok', true, 'linked', true, 'already_linked', true, 'link_id', existing_by_user.id);
    end if;
    raise exception 'Destination identity is already linked to a different account' using errcode='23505';
  end if;

  insert into public.game_links(user_id, game_key, external_player_id)
  values (p_crashout_user_id, p_game_key, btrim(p_external_player_id))
  returning * into created_link;

  insert into public.audit_log(actor, action, target_type, target_id, metadata)
  values (
    p_crashout_user_id,
    case when is_pilot then 'destination.sso_pilot_identity_claimed'
      else 'destination.sso_identity_claimed' end,
    'game_link',
    created_link.id::text,
    jsonb_build_object('game_key', p_game_key, 'external_player_id', btrim(p_external_player_id))
  );

  return jsonb_build_object('ok', true, 'linked', true, 'already_linked', false, 'link_id', created_link.id);
end;
$$;

revoke all on function public.claim_destination_identity(public.game_key, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_destination_identity(public.game_key, uuid, text) to service_role;

-- Hold public readiness through legacy token consumption. Only the OIDC
-- gateway can use pilot approval while Poker is awaiting its adapter.
create or replace function public.complete_destination_link(
  p_game_key public.game_key,
  p_token text,
  p_external_player_id text
) returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  link_session public.destination_link_sessions%rowtype;
  claim_result jsonb;
  created_link_id uuid;
begin
  if p_token is null
     or length(p_token) <> 64
     or p_external_player_id is null
     or length(btrim(p_external_player_id)) = 0
     or length(btrim(p_external_player_id)) > 200 then
    raise exception 'Invalid destination link proof'
      using errcode = '22023';
  end if;

  select s.*
    into link_session
    from public.destination_link_sessions s
    join public.destination_integrations i
      on i.game_key = s.game_key
   where s.token_hash = encode(digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex')
     and s.game_key = p_game_key
     and s.consumed_at is null
     and s.expires_at > now()
     and i.enabled = true
     and i.integration_state = 'ready'
   for update of s for share of i;

  if not found then
    raise exception 'Destination link proof is invalid, expired, already used, or for another destination'
      using errcode = '28000';
  end if;

  -- Use the same atomic claim path as destination OIDC sign-in/linking.
  claim_result := public.claim_destination_identity(
    link_session.game_key,
    link_session.user_id,
    btrim(p_external_player_id)
  );

  if coalesce((claim_result ->> 'linked')::boolean, false) is not true
     or claim_result ->> 'link_id' is null then
    raise exception 'Destination identity claim did not complete'
      using errcode = '55000';
  end if;

  created_link_id := (claim_result ->> 'link_id')::uuid;

  update public.destination_link_sessions
     set consumed_at = now()
   where id = link_session.id;

  return created_link_id;
end;
$$;
