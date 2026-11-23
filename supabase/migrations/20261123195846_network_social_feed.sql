create schema network_feed;
revoke all on schema network_feed from public, anon, authenticated, service_role;

create table network_feed.entries (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references network_feed.entries(id) on delete cascade,
  audience text,
  body text not null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  removed_at timestamptz,
  check (
    (parent_id is null and audience is not null and audience in ('network','friends')
      and char_length(btrim(body)) between 1 and 2000)
    or
    (parent_id is not null and audience is null and char_length(btrim(body)) between 1 and 1000)
  )
);

create index feed_posts_recent on network_feed.entries(created_at desc,id desc)
  where parent_id is null and removed_at is null;
create index feed_replies_recent on network_feed.entries(parent_id,created_at desc,id desc)
  where parent_id is not null and removed_at is null;
create index feed_entries_by_author on network_feed.entries(author_id,created_at desc);
create index feed_entries_parent_fk on network_feed.entries(parent_id) where parent_id is not null;

create table network_feed.reactions (
  entry_id uuid not null references network_feed.entries(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  primary key(entry_id,player_id)
);
create index feed_reactions_by_player on network_feed.reactions(player_id);

create table network_feed.reports (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references network_feed.entries(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('spam','harassment','other')),
  details text not null default '' check (char_length(details) <= 500),
  decision text check (decision in ('remove','dismiss')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique(entry_id,reporter_id)
);
create index feed_open_reports on network_feed.reports(created_at,id) where decision is null;
create index feed_reports_by_reporter on network_feed.reports(reporter_id,created_at desc);
alter table network_feed.entries enable row level security;
alter table network_feed.reactions enable row level security;
alter table network_feed.reports enable row level security;
revoke all on all tables in schema network_feed from public, anon, authenticated, service_role;

create function network_feed.actor(member uuid) returns uuid language plpgsql stable set search_path = '' as $$
begin
  if member is null or public.data_api_token_audience_allowed() is not true then
    raise exception 'Sign in to use the Network feed' using errcode = '42501';
  end if;
  return member;
end;
$$;

create function network_feed.friends(a uuid,b uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from public.friendships f where f.status='accepted'
      and ((f.requester=a and f.addressee=b) or (f.requester=b and f.addressee=a))
  );
$$;

create function network_feed.blocked(a uuid,b uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from public.user_blocks bck
    where (bck.blocker=a and bck.blocked=b) or (bck.blocker=b and bck.blocked=a)
  );
$$;

create function network_feed.visible(e network_feed.entries, member uuid)
returns boolean language sql stable set search_path = '' as $$
  select e.removed_at is null and not network_feed.blocked(e.author_id,member) and
    case when e.parent_id is null then
      (e.author_id=member or e.audience='network' or network_feed.friends(e.author_id,member))
    else exists (
      select from network_feed.entries p where p.id=e.parent_id and p.parent_id is null
        and p.removed_at is null and not network_feed.blocked(p.author_id,member)
        and (p.author_id=member or p.audience='network' or network_feed.friends(p.author_id,member))
    ) end;
$$;

create function network_feed.details(e network_feed.entries, member uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id',e.id,'body',e.body,'audience',e.audience,'created_at',e.created_at,'edited_at',e.edited_at,
    'mine',e.author_id=member,'author',jsonb_build_object(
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

create function public.read_network_feed_v1(
  p_view text default 'network', p_post_id uuid default null,
  p_before_at timestamptz default null, p_before_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  member uuid := network_feed.actor(auth.uid());
  post network_feed.entries;
  page jsonb;
  has_more boolean;
begin
  if p_view is null or p_view not in ('network','friends') or (p_before_at is null) <> (p_before_id is null) then
    raise exception 'Invalid feed request' using errcode = '22023';
  end if;
  if p_post_id is not null then
    select e.* into post from network_feed.entries e
    where e.id=p_post_id and e.parent_id is null and network_feed.visible(e,member);
    if not found then
      raise exception 'This post is unavailable' using errcode = 'P0002';
    end if;
  end if;

  with results as (
    select e from network_feed.entries e
    where e.parent_id is not distinct from p_post_id and e.removed_at is null
      and (p_before_at is null or (e.created_at,e.id)<(p_before_at,p_before_id))
      and network_feed.visible(e,member)
      and (p_post_id is not null
        or p_view='network' and e.audience='network'
        or p_view='friends' and (e.author_id=member or network_feed.friends(e.author_id,member)))
    order by e.created_at desc,e.id desc limit 21
  ), ordered as (
    select e,row_number() over (order by (e).created_at desc,(e).id desc) as rn from results
  )
  select coalesce(jsonb_agg(network_feed.details(e,member) order by rn) filter (where rn<=20),'[]'::jsonb),
         count(*)>20 into page,has_more from ordered;

  return jsonb_build_object('items',page,'has_more',has_more,'post',
    case when p_post_id is not null then network_feed.details(post,member) end);
end;
$$;

create function public.publish_feed_entry_v1(p_body text,p_audience text default 'network',p_parent_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  member uuid := network_feed.actor(auth.uid());
  post network_feed.entries;
  entry_uuid uuid;
  recent bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('network-feed:'||member::text,0));
  select count(*) into recent from network_feed.entries
    where author_id=member and created_at>now()-interval '1 minute'
      and (parent_id is null)=(p_parent_id is null);
  if recent >= (case when p_parent_id is null then 5 else 12 end) then
    raise exception 'Wait a minute before posting again' using errcode = '22023';
  end if;
  if p_parent_id is not null then
    select e.* into post from network_feed.entries e
      where e.id=p_parent_id and e.parent_id is null and network_feed.visible(e,member) for share;
    if not found then
      raise exception 'This post is unavailable' using errcode = 'P0002';
    end if;
  end if;
  insert into network_feed.entries(author_id,parent_id,audience,body)
    values(member,p_parent_id,case when p_parent_id is null then p_audience end,btrim(p_body))
    returning id into entry_uuid;
  if p_parent_id is not null and member<>post.author_id then
    insert into public.notifications(user_id,title,body)
      values(post.author_id,'New feed reply','Someone replied to your post in the Network feed.');
  end if;
  return entry_uuid;
end;
$$;

create function public.manage_feed_entry_v1(p_entry_id uuid,p_body text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare member uuid := network_feed.actor(auth.uid());
begin
  update network_feed.entries as e set
    body=case when p_body is null then body else btrim(p_body) end,
    edited_at=case when p_body is not null and btrim(p_body)<>body then now() else edited_at end,
    removed_at=case when p_body is null then now() else removed_at end
  where id=p_entry_id and author_id=member and removed_at is null
    and (p_body is null or network_feed.visible(e,member));
  if not found then
    raise exception 'This entry is unavailable to edit' using errcode = 'P0002';
  end if;
end;
$$;

create function public.set_feed_reaction_v1(p_post_id uuid,p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare member uuid := network_feed.actor(auth.uid());
begin
  perform 1 from network_feed.entries e
  where e.id=p_post_id and e.parent_id is null and network_feed.visible(e,member) for share;
  if not found then
    raise exception 'This post is unavailable' using errcode = 'P0002';
  end if;
  if p_active then
    insert into network_feed.reactions(entry_id,player_id) values(p_post_id,member)
    on conflict do nothing;
  else
    delete from network_feed.reactions where entry_id=p_post_id and player_id=member;
  end if;
end;
$$;

create function public.report_feed_entry_v1(p_entry_id uuid,p_reason text,p_details text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare member uuid := network_feed.actor(auth.uid());
begin
  perform pg_advisory_xact_lock(hashtextextended('network-feed:'||member::text,0));
  if (select count(*) from network_feed.reports where reporter_id=member and created_at>now()-interval '1 minute')>=6 then
    raise exception 'Wait a minute before submitting another report' using errcode = '22023';
  end if;
  perform 1 from network_feed.entries e
    where e.id=p_entry_id and e.author_id<>member and network_feed.visible(e,member) for share;
  if not found then
    raise exception 'This entry is unavailable to report' using errcode = 'P0002';
  end if;
  insert into network_feed.reports(entry_id,reporter_id,reason,details)
  values(p_entry_id,member,p_reason,btrim(coalesce(p_details,''))) on conflict do nothing;
end;
$$;

create function network_feed.staff(actor_id uuid) returns uuid language plpgsql stable set search_path = '' as $$
declare member uuid := network_feed.actor(actor_id);
begin
  if not exists(select from public.user_roles r where r.user_id=member and r.role in ('moderator','admin','superadmin')) then
    raise exception 'Moderator access required' using errcode = '42501';
  end if;
  return member;
end;
$$;

create function public.list_feed_reports_v1() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform network_feed.staff(auth.uid());
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',r.id,'reason',r.reason,'details',r.details,'created_at',r.created_at,
      'author',p.username,'body',e.body,'kind',case when e.parent_id is null then 'Post' else 'Reply' end
    ) order by r.created_at,r.id)
    from (select * from network_feed.reports where decision is null order by created_at,id limit 30) r
    join network_feed.entries e on e.id=r.entry_id
    join public.profiles p on p.id=e.author_id
  ),'[]'::jsonb);
end;
$$;

create function public.review_feed_report_v1(p_report_id uuid,p_decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  member uuid := network_feed.staff(auth.uid());
  target uuid;
begin
  if p_decision is null or p_decision not in ('remove','dismiss') then
    raise exception 'Invalid review decision' using errcode = '22023';
  end if;
  select r.entry_id into target from network_feed.reports r where r.id=p_report_id;
  if not found then
    raise exception 'This report is unavailable' using errcode = 'P0002';
  end if;
  perform 1 from network_feed.entries where id=target for update;

  update network_feed.reports set decision=p_decision,reviewed_at=now()
    where id=p_report_id and decision is null;
  if not found then
    raise exception 'This report has already been reviewed' using errcode = '22023';
  end if;
  if p_decision='remove' then
    update network_feed.entries set removed_at=now() where id=target and removed_at is null;
    update network_feed.reports set decision='remove',reviewed_at=now() where entry_id=target and decision is null;
  end if;
  insert into public.audit_log(actor,action,target_type,target_id,metadata)
    values(member,'feed.report_reviewed','feed_entry',target::text,
      jsonb_build_object('report_id',p_report_id,'decision',p_decision));
end;
$$;

revoke all on all functions in schema network_feed from public, anon, authenticated, service_role;
revoke all on function public.read_network_feed_v1(text,uuid,timestamptz,uuid),
  public.publish_feed_entry_v1(text,text,uuid), public.manage_feed_entry_v1(uuid,text),
  public.set_feed_reaction_v1(uuid,boolean), public.report_feed_entry_v1(uuid,text,text),
  public.list_feed_reports_v1(), public.review_feed_report_v1(uuid,text)
from public, anon, authenticated;
grant execute on function public.read_network_feed_v1(text,uuid,timestamptz,uuid),
  public.publish_feed_entry_v1(text,text,uuid), public.manage_feed_entry_v1(uuid,text),
  public.set_feed_reaction_v1(uuid,boolean), public.report_feed_entry_v1(uuid,text,text),
  public.list_feed_reports_v1(), public.review_feed_report_v1(uuid,text)
to authenticated;
