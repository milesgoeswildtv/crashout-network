create schema network_onboarding;
revoke all on schema network_onboarding from public, anon, authenticated;

create table network_onboarding.tours (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null check (status in ('welcome', 'guided', 'skipped', 'completed')),
  step text check (step in ('adopt', 'workshop', 'life', 'coin', 'exchange', 'rarity', 'feed', 'community', 'games', 'radio', 'home')),
  revision integer not null default 0 check (revision >= 0),
  completed_at timestamptz,
  check ((status = 'guided') = (step is not null))
);
alter table network_onboarding.tours enable row level security;
revoke all on network_onboarding.tours from public, anon, authenticated;

-- Only accounts provisioned after this migration receive the automatic welcome.
create function network_onboarding.on_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into network_onboarding.tours (user_id, status) values (new.id, 'welcome');
  return new;
end $$;

create trigger on_auth_user_created_onboarding
after insert on auth.users for each row execute function network_onboarding.on_signup();
revoke all on function network_onboarding.on_signup() from public, anon, authenticated;

-- A starter claim and its companion initialization commit together. Existing
-- companion XP and preferences survive adoption or any retry.
create function network_onboarding.initialize_starter() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform deoen_life.ensure_companion(new.user_id);
  return new;
end $$;

create trigger initialize_starter_companion
after insert on network_economy.degen_starter_claims
for each row execute function network_onboarding.initialize_starter();
revoke all on function network_onboarding.initialize_starter() from public, anon, authenticated;

create function network_onboarding.tour(p_action text, p_revision integer, p_step text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := network_economy.member();
  tour network_onboarding.tours%rowtype;
begin
  if p_action is distinct from 'read' then
    -- Serialize transitions across tabs and devices, including the first replay
    -- for a legacy account with no onboarding row.
    perform network_economy.lock_member(actor);
    select * into tour from network_onboarding.tours where user_id = actor for update;
    if coalesce(tour.revision, 0) = p_revision then
      if p_action = 'replay' and (tour.status is null or tour.status in ('skipped', 'completed')) then
        insert into network_onboarding.tours as saved (user_id, status, step, revision)
        values (actor, 'guided', 'adopt', 1)
        on conflict (user_id) do update
          set status = excluded.status, step = excluded.step, revision = saved.revision + 1;
      elsif p_action = 'start' and tour.status = 'welcome' then
        update network_onboarding.tours set status = 'guided', step = 'adopt', revision = revision + 1
        where user_id = actor;
      elsif p_action = 'move' and tour.status = 'guided' and p_step is not null then
        update network_onboarding.tours set step = p_step, revision = revision + 1
        where user_id = actor;
      elsif p_action = 'skip' and tour.status in ('welcome', 'guided') then
        update network_onboarding.tours set status = 'skipped', step = null, revision = revision + 1
        where user_id = actor;
      elsif p_action = 'finish' and tour.status = 'guided' and tour.step = 'home' then
        update network_onboarding.tours set status = 'completed', step = null, revision = revision + 1,
          completed_at = coalesce(completed_at, now())
        where user_id = actor;
      end if;
    end if;
  end if;

  select * into tour from network_onboarding.tours where user_id = actor;
  return jsonb_build_object('status', coalesce(tour.status, 'idle'), 'step', tour.step,
    'revision', coalesce(tour.revision, 0), 'completedAt', tour.completed_at);
end $$;

create function public.network_onboarding_v1(
  p_action text default 'read', p_revision integer default null, p_step text default null
) returns jsonb language sql security invoker set search_path = '' as $$
  select network_onboarding.tour(p_action, p_revision, p_step)
$$;

revoke all on function network_onboarding.tour(text, integer, text),
  public.network_onboarding_v1(text, integer, text) from public, anon, authenticated;
grant usage on schema network_onboarding to authenticated;
grant execute on function network_onboarding.tour(text, integer, text),
  public.network_onboarding_v1(text, integer, text) to authenticated;
