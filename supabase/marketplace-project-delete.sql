-- Permit clients to delete only their own open or cancelled projects.
-- Proposals and messages cascade from the project, so deletion is explicit in the UI.
-- Apply after supabase/marketplace.sql and marketplace-agreement.sql.

grant delete on public.projects to authenticated;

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
        and status in ('open', 'cancelled')
        and exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid()) and p.role = 'client'
        )
      );
  end if;
end
$$;
