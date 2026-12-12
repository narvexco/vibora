-- Narrow server-side read grants required by /api/admin-freelancers.
-- Apply after marketplace.sql and freelancer-workspace.sql in Supabase SQL Editor.
-- The service_role key remains server-only; browser roles receive none of these grants.
grant select on table public.projects, public.proposals to service_role;
grant select (freelancer_id, status) on public.freelancer_work to service_role;
grant select (freelancer_id, amount, status, created_at, currency) on public.freelancer_charges to service_role;
