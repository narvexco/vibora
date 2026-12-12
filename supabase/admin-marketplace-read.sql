-- Narrow server-side read grants required by /api/admin-freelancers.
-- Apply after marketplace.sql in Supabase SQL Editor. The service_role key
-- remains server-only; these grants do not expose data to anon/authenticated.
grant select on table public.projects, public.proposals to service_role;
