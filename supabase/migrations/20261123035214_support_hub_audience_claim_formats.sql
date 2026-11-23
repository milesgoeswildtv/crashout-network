-- Supabase Auth can serialize a single audience as a string or an array.
-- Require the exact hub audience in either representation.
create or replace function public.data_api_token_audience_allowed()
returns boolean
language sql
stable
set search_path = ''
as $guard$
  select
    (
      current_user = 'anon'
      and coalesce(auth.jwt() ->> 'role','anon') = 'anon'
      and auth.jwt() ->> 'client_id' is null
      and auth.jwt() ->> 'sub' is null
    )
    or
    (
      auth.jwt() ->> 'role' = 'anon'
      and auth.jwt() ->> 'iss' = 'supabase'
      and auth.jwt() ? 'ref'
    )
    or
    (
      auth.jwt() ->> 'role' = 'authenticated'
      and auth.jwt() -> 'aud' in ('"authenticated"'::jsonb, '["authenticated"]'::jsonb)
      and not (auth.jwt() ? 'client_id')
    )
$guard$;
