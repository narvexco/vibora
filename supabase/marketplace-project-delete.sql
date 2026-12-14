-- Permit clients to delete/archive their own open or cancelled projects,
-- and permit the server-only service_role to archive or permanently delete projects for admin control.
-- Apply after supabase/marketplace.sql and marketplace-agreement.sql.

grant delete on public.projects to authenticated;
grant select, update, delete on public.projects to service_role;
grant select, delete on public.proposals to service_role;
grant select, delete on public.project_messages to service_role;
grant select, delete on public.project_reviews to service_role;
grant select, delete on public.project_reports to service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'projects'
      and policyname = 'Clients delete their own inactive projects'
  ) then
    create policy "Clients delete their own inactive projects"
      on public.projects
      for delete to authenticated
      using (
        client_id = (select auth.uid())
        and status in ('open', 'cancelled', 'awaiting_freelancer')
        and exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid()) and p.role = 'client'
        )
      );
  end if;
end
$$;
