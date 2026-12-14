-- Allow the same subjectless publishable-key requests as the public Data API
-- guard when invoking this read-only catalog through its definer role.
CREATE OR REPLACE FUNCTION public.network_economy_config_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'enabled', s.enabled,
    'names', s.names,
    'catalog', CASE WHEN s.enabled THEN network_economy.catalog(NULL, false) ELSE '[]'::jsonb END,
    'rep_catalog', jsonb_build_object(
      'ranks', coalesce((
        SELECT jsonb_agg(jsonb_build_object('from', tier.min_level, 'to', tier.max_level,
          'name', tier.name, 'icon', tier.icon, 'color', tier.color) ORDER BY tier.min_level)
        FROM (
          SELECT r.*, lead(r.min_level, 1, c.cap + 1) OVER (ORDER BY r.min_level) - 1 AS max_level
          FROM network_economy.ranks r WHERE s.enabled AND r.min_level <= c.cap
        ) tier
      ), '[]'::jsonb),
      'milestones', coalesce((
        SELECT jsonb_agg(jsonb_build_object('level', m.level, 'id', p.id, 'name', p.name,
          'placeholder', i.placeholder, 'preview', CASE WHEN NOT i.placeholder THEN i.preview END)
          ORDER BY m.level, p.name, p.id)
        FROM network_economy.milestones m
        JOIN public.shop_products p ON p.id = m.product_id
        JOIN network_economy.items i ON i.product_id = m.product_id
        WHERE s.enabled AND m.level <= c.cap AND i.acquisition = 'earned'
      ), '[]'::jsonb)
    )
  )
  FROM network_economy.settings s JOIN network_economy.curves c ON c.version = s.curve_version
  WHERE public.data_api_token_audience_allowed() OR (
    -- PostgREST's SET LOCAL ROLE survives the definer switch of current_user.
    current_setting('role', true) = 'anon'
    AND coalesce(auth.jwt() ->> 'role', 'anon') = 'anon'
    AND auth.jwt() ->> 'client_id' IS NULL
    AND auth.jwt() ->> 'sub' IS NULL
  )
$$;
