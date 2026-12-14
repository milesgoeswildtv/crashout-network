-- Applied by the staging workflow after it verifies the fixed staging project ID.
-- Reserved addresses are temporary and writable only through privileged database access.
create table if not exists network_economy.staging_auth_fixtures (
  email text primary key check (email ~ '^progression-[0-9a-f]{12}@example[.]net$'),
  client_id uuid not null,
  expires_at timestamptz not null
);
alter table network_economy.staging_auth_fixtures enable row level security;
revoke all on table network_economy.staging_auth_fixtures from public, anon, authenticated;

create or replace function public.require_network_social_provider() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.raw_app_meta_data->>'provider','') not in ('discord', 'custom:telegram') then
    if coalesce(new.raw_app_meta_data->>'provider','') <> 'email'
       or not exists (
         select from network_economy.staging_auth_fixtures f where f.email = new.email and f.expires_at > now()
       ) then
      raise exception 'Continue with Discord or Telegram' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.require_network_social_provider() from public, anon, authenticated;

create or replace function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  claims jsonb := coalesce(event->'claims','{}'::jsonb);
  metadata jsonb := claims->'app_metadata';
  method text := coalesce(event->>'authentication_method','');
  allowed_social boolean;
  allowed_fixture boolean;
begin
  allowed_social := method in ('oauth', 'token_refresh', 'oauth_provider/authorization_code',
                               'totp', 'mfa/phone', 'mfa/webauthn', 'mfa/recovery_code')
    and (coalesce(metadata->>'provider','') in ('discord', 'custom:telegram')
         or coalesce(metadata->'providers' ?| array['discord','custom:telegram'],false));

  allowed_fixture := coalesce(metadata->>'staging_verification','') = 'true'
    and method in ('password','token_refresh','oauth_provider/authorization_code')
    and exists (
      select from network_economy.staging_auth_fixtures f join auth.users u on u.email = f.email
      where u.id::text = event->>'user_id' and f.expires_at > now()
        and (nullif(claims->>'client_id','') is null or f.client_id::text = claims->>'client_id')
    );

  if not allowed_social and not allowed_fixture then
    raise exception 'Continue with Discord or Telegram' using errcode = '42501';
  end if;
  if nullif(claims->>'client_id','') is not null then
    claims := jsonb_set(claims, '{role}', to_jsonb('crashout_oauth_client'::text), true);
  end if;
  return jsonb_build_object('claims',claims);
end;
$$;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke all on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
