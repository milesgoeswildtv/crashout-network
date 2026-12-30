-- The Network owns the look. Avatar uploads and equipped items retain their existing owners.
create table network_feed.deoen_looks (
  player_id uuid primary key references public.profiles(id) on delete cascade,
  finish text not null check (finish in ('flash', 'silver', 'sepia')),
  status text not null check (char_length(status) <= 80)
);

-- Only the trusted publishing backend or a database operator may attach a room.
-- Store identifiers only. The game owns room visibility, live state and seat assignment.
create table network_feed.highlight_sources (
  entry_id uuid primary key references network_feed.entries(id) on delete cascade,
  game_slug text not null references public.network_destinations(slug),
  free_play_table_code text check (
    free_play_table_code is null or (game_slug = 'poker' and free_play_table_code ~ '^[A-Z0-9]{6}$')
  )
);

alter table network_feed.deoen_looks enable row level security;
alter table network_feed.highlight_sources enable row level security;
revoke all on network_feed.deoen_looks, network_feed.highlight_sources from public, anon, authenticated, service_role;

create or replace function network_feed.deoen_portrait(member uuid)
returns text language sql stable set search_path = '' as $$
  select coalesce(item.asset, p.avatar_url)
  from public.profiles p
  left join network_economy.equipped equipped
    on equipped.user_id = p.id and equipped.context = 'network' and equipped.category = 'avatar'
  left join network_economy.items item on item.product_id = equipped.product_id and not item.placeholder
  where p.id = member;
$$;

create function public.read_my_deoen_v1()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'finish', coalesce(look.finish, 'flash'),
    'status', coalesce(look.status, ''),
    'portrait', network_feed.deoen_portrait(p.id)
  )
  from public.profiles p
  left join network_feed.deoen_looks look on look.player_id = p.id
  where p.id = network_feed.actor(auth.uid());
$$;

create function public.save_my_deoen_v1(p_finish text, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare member uuid := network_feed.actor(auth.uid());
begin
  insert into network_feed.deoen_looks(player_id, finish, status)
    values (member, p_finish, btrim(p_status))
    on conflict (player_id) do update set finish = excluded.finish, status = excluded.status;
  return jsonb_build_object('finish', p_finish, 'status', btrim(p_status),
    'portrait', network_feed.deoen_portrait(member));
end;
$$;

create or replace function network_feed.details(e network_feed.entries, member uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id',e.id,'body',e.body,'audience',e.audience,'created_at',e.created_at,'edited_at',e.edited_at,
    'mine',e.author_id=member,'clip_path',e.clip_path,'author',jsonb_build_object(
      'username',p.username,'name',p.display_name,'avatar',p.avatar_url,
      'player_id',p.player_id,'portrait',network_feed.deoen_portrait(p.id),
      'finish',coalesce(look.finish,'flash')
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
  from public.profiles p
  left join network_feed.deoen_looks look on look.player_id = p.id
  where p.id=e.author_id;
$$;

create function public.read_house_highlight_v1(p_clip_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member uuid := network_feed.actor(auth.uid());
begin
  return (
    select network_feed.details(e, member) || jsonb_build_object(
      'game_slug', source.game_slug,
      'table_code', case when destination.availability = 'available' and destination.release_stage = 'live'
        and destination.website_network_sign_in then source.free_play_table_code end
    )
    from network_feed.entries e
    left join network_feed.highlight_sources source on source.entry_id = e.id
    left join public.network_destination_catalog_v1 destination on destination.slug = source.game_slug
    where e.parent_id is null and e.removed_at is null and e.audience = 'network'
      and e.clip_path is not null and network_feed.visible(e, member)
      and (p_clip_id is null or e.id = p_clip_id)
    order by e.created_at desc, e.id desc
    limit 1
  );
end;
$$;

revoke all on function public.read_my_deoen_v1(), public.save_my_deoen_v1(text,text),
  public.read_house_highlight_v1(uuid) from public, anon, authenticated;
grant execute on function public.read_my_deoen_v1(), public.save_my_deoen_v1(text,text),
  public.read_house_highlight_v1(uuid) to authenticated;
