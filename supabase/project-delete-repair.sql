-- Atomic, server-only project removal.
-- Run after marketplace.sql, marketplace-agreement.sql, marketplace-operations.sql,
-- ecosystem.sql, and payments.sql (when payments are enabled).
-- The API authenticates the caller and checks client ownership/master-admin role.
-- This database function is callable only with the server-side service_role key.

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
begin
  if (select auth.role()) is distinct from 'service_role' then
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
    -- Keep the payment ledger intact. Dynamic SQL lets this migration work even
    -- if payments.sql has not been installed in a given environment.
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

    -- Known project child tables use ON DELETE CASCADE. Financial records use
    -- ON DELETE RESTRICT and were checked above, preserving their audit trail.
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

-- Keep project removal on the authenticated server endpoint; browser roles must
-- not directly hard-delete project rows around payment-history checks.
revoke delete on public.projects from authenticated;
drop policy if exists "Clients delete their own inactive projects" on public.projects;

notify pgrst, 'reload schema';
