-- Apply after verifying authenticated game sign-in on both official domains.
update public.network_destinations as destination
set standalone_launch_url = domains.official_url
from (values
  ('killer-among-us', 'https://killer-among-us.afterdarklabs.workers.dev', 'https://degenkillersclub.com'),
  ('poker', 'https://blackglass-poker-remaster.afterdarklabs.workers.dev', 'https://foldedpoker.com')
) as domains(slug, legacy_url, official_url)
where destination.slug = domains.slug
  and destination.standalone_launch_url = domains.legacy_url;
