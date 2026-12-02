create table public.network_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('event', 'giveaway', 'tournament', 'playtest', 'shop_drop', 'discount', 'new_game')),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text not null check (char_length(btrim(description)) between 1 and 1500),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  join_url text check (char_length(join_url) <= 1000 and join_url ~ '^https://[^[:space:]]+$'),
  recap_post_id uuid references network_feed.entries(id) on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);

create index network_event_schedule on public.network_events(starts_at, id) where cancelled_at is null;
create index network_event_archive on public.network_events(ends_at desc, id) where cancelled_at is null;
create index network_event_recap on public.network_events(recap_post_id) where recap_post_id is not null;
alter table public.network_events enable row level security;
revoke all on public.network_events from public, anon, authenticated;
grant select on public.network_events to anon, authenticated;
grant insert, update on public.network_events to authenticated;
create policy oauth_id_token_audience_guard on public.network_events as restrictive for all to anon, authenticated
  using (public.data_api_token_audience_allowed()) with check (public.data_api_token_audience_allowed());
create policy network_events_read on public.network_events for select to anon, authenticated using (true);
create policy network_events_create on public.network_events for insert to authenticated with check ((select public.is_admin()));
create policy network_events_update on public.network_events for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create table public.network_event_rsvps (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  event_id uuid not null references public.network_events(id) on delete cascade,
  accepted_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create index network_event_rsvps_by_event on public.network_event_rsvps(event_id);
alter table public.network_event_rsvps enable row level security;
revoke all on public.network_event_rsvps from public, anon, authenticated;
grant select, delete on public.network_event_rsvps to authenticated;
grant insert (event_id) on public.network_event_rsvps to authenticated;
create policy oauth_id_token_audience_guard on public.network_event_rsvps as restrictive for all to anon, authenticated
  using (public.data_api_token_audience_allowed()) with check (public.data_api_token_audience_allowed());
create policy rsvp_owner on public.network_event_rsvps as restrictive for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy rsvp_read on public.network_event_rsvps for select to authenticated using (true);
create policy rsvp_leave on public.network_event_rsvps for delete to authenticated using (true);
create policy rsvp_accept on public.network_event_rsvps for insert to authenticated with check (
  exists (select from public.network_events e where e.id = event_id and e.cancelled_at is null and e.ends_at > now())
);

-- Clip files inherit the visibility and moderation of the post that references them.
alter table network_feed.entries add column clip_path text unique;
alter table network_feed.entries add constraint feed_clip_attachment check (
  clip_path is null or (parent_id is null and clip_path ~ ('^' || author_id::text || '/[0-9a-f-]{36}\.(mp4|webm)$'))
);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('network-clips', 'network-clips', false, 26214400, array['video/mp4', 'video/webm']);

create function network_feed.can_read_clip(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and public.data_api_token_audience_allowed() and exists (
    select from network_feed.entries entry
    where entry.clip_path = path and network_feed.visible(entry, auth.uid())
  );
$$;
revoke all on function network_feed.can_read_clip(text) from public, anon, authenticated;
grant execute on function network_feed.can_read_clip(text) to authenticated;
create policy network_clips_read on storage.objects for select to authenticated using (
  bucket_id = 'network-clips' and network_feed.can_read_clip(name)
);
create policy network_clips_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'network-clips' and public.data_api_token_audience_allowed()
  and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}\.(mp4|webm)$')
);
-- Failed publications are cleaned up by the publisher. An owner cannot remove an attached clip directly.
create function network_feed.is_unattached_clip(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select from network_feed.entries entry where entry.clip_path = path);
$$;
revoke all on function network_feed.is_unattached_clip(text) from public, anon, authenticated;
grant execute on function network_feed.is_unattached_clip(text) to authenticated;
create policy network_clips_owner_cleanup_read on storage.objects for select to authenticated using (
  bucket_id = 'network-clips' and public.data_api_token_audience_allowed()
  and (storage.foldername(name))[1] = (select auth.uid())::text and network_feed.is_unattached_clip(name)
);
create policy network_clips_owner_cleanup on storage.objects for delete to authenticated using (
  bucket_id = 'network-clips' and public.data_api_token_audience_allowed()
  and (storage.foldername(name))[1] = (select auth.uid())::text and network_feed.is_unattached_clip(name)
);

create or replace function network_feed.details(e network_feed.entries, member uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id',e.id,'body',e.body,'audience',e.audience,'created_at',e.created_at,'edited_at',e.edited_at,
    'mine',e.author_id=member,'clip_path',e.clip_path,'author',jsonb_build_object(
      'username',p.username,'name',p.display_name,'avatar',p.avatar_url
    ),
    'reaction_count',case when e.parent_id is null then (
      select count(*) from network_feed.reactions r where r.entry_id=e.id and not network_feed.blocked(r.player_id,member)
    ) else 0 end,
    'reply_count',case when e.parent_id is null then (
      select count(*) from network_feed.entries c where c.parent_id=e.id and c.removed_at is null
        and not network_feed.blocked(c.author_id,member)
    ) else 0 end,
    'reacted',exists(select from network_feed.reactions r where r.entry_id=e.id and r.player_id=member)
  )
  from public.profiles p where p.id=e.author_id;
$$;

create function public.publish_network_clip_v1(p_body text, p_audience text, p_path text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  member uuid := network_feed.actor(auth.uid());
  entry uuid;
begin
  if p_path !~ ('^' || member::text || '/[0-9a-f-]{36}\.(mp4|webm)$') or p_path is null then
    raise exception 'Invalid clip attachment' using errcode = '22023';
  end if;
  perform from storage.objects o where o.bucket_id = 'network-clips' and o.name = p_path for share;
  if not found then raise exception 'Clip upload is unavailable' using errcode = 'P0002'; end if;
  entry := public.publish_feed_entry_v1(p_body, p_audience, null);
  update network_feed.entries set clip_path = p_path where id = entry;
  return entry;
end;
$$;
revoke all on function public.publish_network_clip_v1(text,text,text) from public, anon, authenticated;
grant execute on function public.publish_network_clip_v1(text,text,text) to authenticated;

-- Players choose whether trusted game achievement progress can appear on the Network.
create table public.network_royalty_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  show_progress boolean not null default false
);
alter table public.network_royalty_preferences enable row level security;
revoke all on public.network_royalty_preferences from public, anon, authenticated;
grant select, insert, update on public.network_royalty_preferences to authenticated;
create policy oauth_id_token_audience_guard on public.network_royalty_preferences as restrictive for all to anon, authenticated
  using (public.data_api_token_audience_allowed()) with check (public.data_api_token_audience_allowed());
create policy royalty_preferences_owner on public.network_royalty_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- The same daily window applies to every viewer. Private posts are excluded from discovery.
create index network_feed_daily_clips on network_feed.entries(created_at desc,id)
  where parent_id is null and removed_at is null and audience = 'network' and clip_path is not null;
create function public.read_network_royalty_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member uuid := network_feed.actor(auth.uid());
begin
  return (
    with recent as materialized (
      select e, e.clip_path, e.created_at, e.id, (
        select count(*) from network_feed.reactions r
        where r.entry_id = e.id and not network_feed.blocked(r.player_id, member)
      ) as likes
      from network_feed.entries e
      where e.parent_id is null and e.audience = 'network' and e.removed_at is null
        and e.created_at >= date_trunc('day', now(), 'UTC')
        and network_feed.visible(e, member)
    )
    select jsonb_build_object(
      'clip', (select network_feed.details(e, member) from recent where clip_path is not null
        order by likes desc, created_at, id limit 1),
      'post', (select network_feed.details(e, member) from recent where clip_path is null and likes > 0
        order by likes desc, created_at, id limit 1),
      'stat', (
        select jsonb_build_object('player_name', p.display_name, 'achievement', d.name,
          'progress', pr.progress_count, 'game_name', g.name)
        from public.achievement_definitions d
        join public.network_destination_catalog_v1 g on g.game_key = d.game_key
        join public.achievement_progress pr on pr.achievement_id = d.id
        join public.profiles p on p.id = pr.user_id
        join public.network_royalty_preferences pref on pref.user_id = p.id and pref.show_progress
        where d.active and d.scope = 'game' and pr.updated_at >= date_trunc('day', now(), 'UTC')
          and pr.progress_count > 0 and not network_feed.blocked(pr.user_id, member)
        order by d.updated_at desc, d.id, pr.progress_count desc, pr.updated_at, pr.user_id limit 1
      )
    )
  );
end;
$$;
revoke all on function public.read_network_royalty_v1() from public, anon, authenticated;
grant execute on function public.read_network_royalty_v1() to authenticated;

-- A challenge is a player-to-player invite. The destination owns its matches and game results.
create table network_feed.challenges (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade check (recipient <> sender),
  destination_slug text not null references public.network_destinations(slug),
  message text not null check (char_length(btrim(message)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '1 day')
);
alter table network_feed.challenges enable row level security;
revoke all on network_feed.challenges from public, anon, authenticated, service_role;
create index challenges_by_sender on network_feed.challenges(sender, created_at desc);
create index challenges_by_recipient on network_feed.challenges(recipient, created_at desc);
create index challenges_by_destination on network_feed.challenges(destination_slug);
create unique index one_pending_challenge on network_feed.challenges(sender, recipient, destination_slug) where status = 'pending';

create function public.send_network_challenge_v1(p_player_id text,p_slug text,p_message text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  member uuid := network_feed.actor(auth.uid());
  target uuid;
  challenge_id uuid;
  display_title text;
begin
  select id into target from public.profiles where player_id = upper(btrim(p_player_id));
  if target is null or target = member or network_feed.blocked(member,target) then
    raise exception 'This player is unavailable for challenges' using errcode = '22023';
  end if;
  select name into display_title from public.network_destination_catalog_v1
    where slug = p_slug and availability = 'available' and launch_url is not null;
  if display_title is null then
    raise exception 'This game is unavailable for challenges' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('network-challenge:' || member::text, 0));
  if (select count(*) from network_feed.challenges where sender = member and created_at > now() - interval '1 hour') >= 8 then
    raise exception 'Wait before sending more challenges' using errcode = '22023';
  end if;
  update network_feed.challenges set status = 'expired'
    where sender = member and recipient = target and destination_slug = p_slug
      and status = 'pending' and expires_at <= now();
  insert into network_feed.challenges(sender,recipient,destination_slug,message)
    values(member,target,p_slug,btrim(p_message)) returning id into challenge_id;
  insert into public.notifications(user_id,title,body)
    values(target,'New game challenge','A player challenged you to ' || display_title || '. Open Challenges to respond.');
  return challenge_id;
exception when unique_violation then
  raise exception 'You already sent this player a pending challenge for this game' using errcode = '22023';
end;
$$;

create function public.read_network_challenges_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member uuid := network_feed.actor(auth.uid());
begin
  return coalesce((
    select jsonb_agg(to_jsonb(results) order by results.created_at desc,results.id desc) from (
      select c.id,c.message,c.created_at,c.expires_at,c.destination_slug,
        d.name as destination_name,d.launch_url,p.display_name as player_name,
        c.recipient=member as incoming,
        case when c.status='pending' and c.expires_at<=now() then 'expired' else c.status end as status
      from network_feed.challenges c
      join public.profiles p on p.id=case when c.sender=member then c.recipient else c.sender end
      left join public.network_destination_catalog_v1 d on d.slug=c.destination_slug
      where (c.recipient=member or c.sender=member) and not network_feed.blocked(c.sender,c.recipient)
      order by c.created_at desc,c.id desc limit 30
    ) results
  ), '[]'::jsonb);
end;
$$;

create function public.respond_network_challenge_v1(p_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  member uuid := network_feed.actor(auth.uid());
  sender_id uuid;
begin
  if p_accept is null then raise exception 'Choose a response' using errcode = '22023'; end if;
  update network_feed.challenges set status = case when p_accept then 'accepted' else 'declined' end
    where id=p_id and recipient=member and status='pending' and expires_at>now()
      and not network_feed.blocked(sender,recipient)
    returning sender into sender_id;
  if not found then raise exception 'This challenge is no longer available' using errcode = '22023'; end if;
  if p_accept then
    insert into public.notifications(user_id,title,body)
      values(sender_id,'Challenge accepted','A player accepted your challenge. Open Challenges to enter the game.');
  end if;
end;
$$;
revoke all on function public.send_network_challenge_v1(text,text,text), public.read_network_challenges_v1(),
  public.respond_network_challenge_v1(uuid,boolean) from public, anon, authenticated;
grant execute on function public.send_network_challenge_v1(text,text,text), public.read_network_challenges_v1(),
  public.respond_network_challenge_v1(uuid,boolean) to authenticated;

create function public.read_network_clips_v1(
  p_view text default 'network', p_post_id uuid default null,
  p_before_at timestamptz default null, p_before_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member uuid := network_feed.actor(auth.uid());
begin
  if p_view is distinct from 'network' or p_post_id is not null
    or (p_before_at is null) <> (p_before_id is null) then
    raise exception 'Invalid clips request' using errcode = '22023';
  end if;
  return (
    with results as (
      select e from network_feed.entries e
      where e.parent_id is null and e.removed_at is null and e.audience = 'network' and e.clip_path is not null
        and network_feed.visible(e, member)
        and (p_before_at is null or (e.created_at, e.id) < (p_before_at, p_before_id))
      order by e.created_at desc,e.id desc limit 21
    ), ordered as (
      select e,row_number() over (order by (e).created_at desc,(e).id desc) as rn from results
    )
    select jsonb_build_object('post', null, 'has_more', count(*) > 20,
      'items', coalesce(jsonb_agg(network_feed.details(e, member) order by rn) filter (where rn <= 20), '[]'::jsonb))
    from ordered
  );
end;
$$;
revoke all on function public.read_network_clips_v1(text,uuid,timestamptz,uuid) from public, anon, authenticated;
grant execute on function public.read_network_clips_v1(text,uuid,timestamptz,uuid) to authenticated;
