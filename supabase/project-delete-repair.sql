-- Atomic, server-only project removal.
-- Run in Supabase SQL Editor. Callable only with the server-side service_role / secret key.

grant delete on public.projects to authenticated;
grant select, update, delete on public.projects to service_role;
grant select, delete on public.proposals to service_role;
grant select, delete on public.project_messages to service_role;

create or replace function public.vibora_remove_project(
  p_project_id uuid,
  p_permanent boolean default false
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
  has_payment_history boolean := false;
  caller_role text := coalesce(
    nullif(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
    nullif((select auth.role()), ''),
    nullif(pg_catalog.current_setting('role', true), '')
  );
begin
  if caller_role is distinct from 'service_role' then
    raise exception 'Service role required.' using errcode = '42501';
  end if;

  select p.status into current_status
  from public.projects as p
  where p.id = p_project_id
  for update;

  if not found then
    return 'not_found';
  end if;

  if p_permanent then
    if to_regclass('public.payment_transactions') is not null then
      execute 'select exists (select 1 from public.payment_transactions where project_id = $1)'
        into has_payment_history
        using p_project_id;
    end if;

    if has_payment_history then
      if current_status in ('open', 'awaiting_freelancer') then
        update public.projects
          set status = 'cancelled', updated_at = now()
          where id = p_project_id;
      end if;
      return 'retained_payment_history';
    end if;

    delete from public.projects where id = p_project_id;
    return 'deleted';
  end if;

  if current_status not in ('open', 'awaiting_freelancer', 'cancelled') then
    return 'inactive_project_required';
  end if;

  update public.projects
    set status = 'cancelled', updated_at = now()
    where id = p_project_id;
  return 'archived';
end;
$$;

revoke all on function public.vibora_remove_project(uuid, boolean) from public, anon, authenticated;
grant execute on function public.vibora_remove_project(uuid, boolean) to service_role;

notify pgrst, 'reload schema';
