-- Keep historical catalog rows available to internal operations only.
alter policy catalog_read on public.network_destinations using (listed);
