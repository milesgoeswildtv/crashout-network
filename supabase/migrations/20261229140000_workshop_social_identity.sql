-- Resolve social portraits from the same owned parts as the Workshop.
create or replace function network_feed.deoen_portrait(member uuid)
returns text language sql stable set search_path = '' as $$
  select part.definition->>'preview'
  from network_economy.degen_parts part
  where part.id = coalesce((
    select network_economy.degen_owned(member, l.items)->>'head'
    from network_economy.degen_loadouts l
    where l.user_id = member and l.active
  ), '01-head-static-wraith');
$$;
