-- Publish the existing Network-authenticated development playtest.
update public.network_destinations
set standalone_launch_url = 'https://killer-among-us.afterdarklabs.workers.dev',
    website_network_sign_in = true
where slug = 'killer-among-us';
