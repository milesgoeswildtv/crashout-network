-- Identity and privilege-boundary regression tests.
-- These assertions intentionally protect the current SECURITY DEFINER design:
-- privileged functions may be callable by authenticated users only when they
-- enforce the caller's identity/role inside the function body.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

select is(
  (select count(*)::integer
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.prosecdef
     and coalesce(array_to_string(p.proconfig,','),'') not like '%search_path=%'),
  0,
  'every public SECURITY DEFINER function pins its search_path'
);

select is(
  (select count(*)::integer
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.prosecdef
     and has_function_privilege('anon',p.oid,'EXECUTE')
     and p.oid not in ('public.network_economy_config_v1()'::regprocedure,
       'public.network_profile_layouts_v1()'::regprocedure)),
  0,
  'anonymous users can only execute approved public catalog functions'
);

select is(
  (select count(*)::integer
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.prosecdef
     and has_function_privilege('authenticated',p.oid,'EXECUTE')
     and position('auth.uid()' in pg_get_functiondef(p.oid))=0
     and p.oid not in ('public.network_economy_config_v1()'::regprocedure,
       'public.network_profile_layouts_v1()'::regprocedure)
     and not (
       (p.proname in ('network_purchase_v1','network_claim_v1','network_equip_v1','network_member_economy_v1',
         'network_reroll_v1','network_profile_cosmetics_v1','network_profile_setup_v1','network_save_profile_v1','purchase_shop_product')
        or p.oid in ('public.network_folded_expire_v1(uuid)'::regprocedure,
          'public.network_degen_loadouts_v1()'::regprocedure,
          'public.network_degen_claim_starter_v1()'::regprocedure,
          'public.network_degen_choose_original_v2(text)'::regprocedure,
          'public.network_degen_equip_original_v2()'::regprocedure,
          'public.network_degen_save_v1(integer,text,jsonb,integer)'::regprocedure,
          'public.network_degen_portraits_v1(text[])'::regprocedure,
          'public.deoen_state_v1()'::regprocedure,
          'public.deoen_preferences_v1(boolean,boolean,boolean,text)'::regprocedure,
          'public.deoen_offers_v1()'::regprocedure,
          'public.deoen_start_v1(uuid,text)'::regprocedure,
          'public.deoen_claim_v1(uuid)'::regprocedure,
          'public.deoen_journal_v1(timestamptz,uuid)'::regprocedure,
          'public.deoen_share_v1(uuid,text)'::regprocedure,
          'public.deoen_d2d_v1(timestamptz,uuid)'::regprocedure,
          'public.deoen_send_v1(text,text,uuid,uuid)'::regprocedure,
          'public.deoen_read_message_v1(uuid)'::regprocedure,
          'public.deoen_report_message_v1(uuid,text)'::regprocedure))
       and position('network_economy.member()' in pg_get_functiondef(p.oid))>0
     )
     and not (
       p.proname in ('network_admin_read_v1','network_admin_save_v1','network_admin_adjust_v1','network_admin_profile_manifest_v1')
       and position('network_economy.admin()' in pg_get_functiondef(p.oid))>0
     )),
  0,
  'every authenticated-callable SECURITY DEFINER function binds behavior to auth.uid()'
);

select is(
  (select count(*)::integer
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.prosecdef
     and p.proname in (
       'admin_find_players','admin_list_player_reports','admin_list_shop_products',
       'admin_network_overview','admin_review_player_report','admin_save_achievement',
       'admin_save_shop_product','admin_set_player_role'
     )
     and pg_get_functiondef(p.oid) not ilike '%is_admin()%'
     and pg_get_functiondef(p.oid) not ilike '%user_roles%'),
  0,
  'every exposed admin function enforces an administrator or moderator role'
);

select ok(
  not has_function_privilege('authenticated','public.complete_destination_link(public.game_key,text,text)','EXECUTE'),
  'browser-authenticated users cannot complete destination links'
);
select ok(
  has_function_privilege('service_role','public.complete_destination_link(public.game_key,text,text)','EXECUTE'),
  'only the trusted service role can execute destination-link completion'
);
select ok(
  has_function_privilege('authenticated','public.start_destination_link(public.game_key,text)','EXECUTE'),
  'signed-in users can start their own destination-link handshake'
);
select ok(
  not has_function_privilege('anon','public.start_destination_link(public.game_key,text)','EXECUTE'),
  'anonymous users cannot start destination-link handshakes'
);

select ok(not has_table_privilege('authenticated','public.destination_link_sessions','SELECT'),
  'authenticated clients cannot read private link-session records');
select ok(not has_table_privilege('anon','public.destination_link_sessions','SELECT'),
  'anonymous clients cannot read private link-session records');
select ok(not has_table_privilege('authenticated','public.achievement_events','SELECT'),
  'authenticated clients cannot read trusted achievement-ingestion events');
select ok(not has_table_privilege('anon','public.achievement_events','SELECT'),
  'anonymous clients cannot read trusted achievement-ingestion events');
select ok(not has_table_privilege('authenticated','public.player_reports','SELECT'),
  'authenticated clients cannot read moderation reports directly');
select ok(not has_table_privilege('anon','public.player_reports','SELECT'),
  'anonymous clients cannot read moderation reports directly');

select ok(
  exists(select 1 from pg_indexes where schemaname='public' and tablename='game_links'
    and indexdef ilike '%(user_id, game_key)%' and indexdef ilike 'create unique%'),
  'a CRASHOUT user can have at most one account link per destination'
);
select ok(
  exists(select 1 from pg_indexes where schemaname='public' and tablename='game_links'
    and indexdef ilike '%(game_key, external_player_id)%' and indexdef ilike 'create unique%'),
  'a destination account can belong to at most one CRASHOUT user'
);

select ok(not has_table_privilege('authenticated','public.destination_integrations','UPDATE'),
  'browser-authenticated users cannot change destination readiness');
select ok(not has_table_privilege('anon','public.destination_integrations','UPDATE'),
  'anonymous users cannot change destination readiness');

select * from finish();
rollback;
