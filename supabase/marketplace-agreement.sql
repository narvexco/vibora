-- Mutual project acceptance and private freelancer-workspace sync.
-- Apply after marketplace.sql, marketplace-operations.sql, and freelancer-workspace.sql.

alter table public.projects drop constraint if exists projects_status_check;
alter table public.projects add constraint projects_status_check
  check (status in ('open', 'awaiting_freelancer', 'in_progress', 'completed', 'cancelled'));

alter table public.proposals drop constraint if exists proposals_status_check;
alter table public.proposals add constraint proposals_status_check
  check (status in ('submitted', 'client_selected', 'accepted', 'declined', 'withdrawn'));
alter table public.proposals add column if not exists declined_by text;
alter table public.proposals add column if not exists declined_at timestamptz;
alter table public.proposals drop constraint if exists proposals_declined_by_check;
alter table public.proposals add constraint proposals_declined_by_check
  check (declined_by is null or declined_by in ('client', 'freelancer'));
create index if not exists proposals_client_declines_idx
  on public.proposals (project_id, declined_at desc) where declined_by = 'client';

alter table public.freelancer_work
  add column if not exists source_project_id uuid references public.projects(id) on delete set null;
-- This row is created from an accepted project, so it must not become an
-- orphaned freelancer work item when its source project is removed.
alter table public.freelancer_work
  drop constraint if exists freelancer_work_source_project_id_fkey;
alter table public.freelancer_work
  add constraint freelancer_work_source_project_id_fkey
  foreign key (source_project_id) references public.projects(id) on delete cascade;
create unique index if not exists freelancer_work_source_project_unique
  on public.freelancer_work (source_project_id) where source_project_id is not null;

create or replace function public.vibora_has_selected_proposal(p_project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.proposals p
    where p.project_id = p_project_id and p.freelancer_id = (select auth.uid())
      and p.status in ('client_selected', 'accepted')
  );
$$;
revoke all on function public.vibora_has_selected_proposal(uuid) from public, anon;
grant execute on function public.vibora_has_selected_proposal(uuid) to authenticated;

drop policy if exists "Clients and eligible freelancers read projects" on public.projects;
create policy "Clients and eligible freelancers read projects" on public.projects for select to authenticated
  using (
    client_id = (select auth.uid())
    or ((select public.vibora_is_approved_freelancer()) and (
      status = 'open' or (select public.vibora_has_selected_proposal(projects.id))
    ))
  );

create or replace function public.vibora_marketplace_agreement_ready()
returns boolean language sql stable security definer set search_path = ''
as $$ select true; $$;
revoke all on function public.vibora_marketplace_agreement_ready() from public, anon;
grant execute on function public.vibora_marketplace_agreement_ready() to authenticated;

-- Client selection starts an invitation; the freelancer must confirm before work begins.
create or replace function public.accept_vibora_proposal(p_proposal_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  selected_project_id uuid;
  project_owner_id uuid;
  current_status text;
  current_proposal_status text;
begin
  select p.project_id, j.client_id, j.status, p.status
    into selected_project_id, project_owner_id, current_status, current_proposal_status
  from public.proposals p join public.projects j on j.id = p.project_id
  where p.id = p_proposal_id for update of p, j;

  if selected_project_id is null or project_owner_id <> (select auth.uid()) then
    raise exception 'Proposal not found.' using errcode = '42501';
  end if;
  if current_status <> 'open' or current_proposal_status <> 'submitted' then
    raise exception 'This proposal is no longer available for selection.' using errcode = '55000';
  end if;

  update public.proposals set status = 'client_selected', updated_at = now() where id = p_proposal_id;
  update public.projects set status = 'awaiting_freelancer', updated_at = now() where id = selected_project_id;
  return selected_project_id;
end;
$$;
revoke all on function public.accept_vibora_proposal(uuid) from public, anon;
grant execute on function public.accept_vibora_proposal(uuid) to authenticated;

create or replace function public.confirm_vibora_proposal(p_proposal_id uuid, p_accept boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  selected_project_id uuid;
  project_owner_id uuid;
  selected_freelancer_id uuid;
  current_status text;
  project_title text;
  project_description text;
  proposed_amount numeric(12,2);
  proposed_currency text;
  client_name text;
  client_email text;
  client_record_id uuid;
begin
  select p.project_id, j.client_id, p.freelancer_id, j.status, j.title, j.description, p.proposed_amount, p.currency
    into selected_project_id, project_owner_id, selected_freelancer_id, current_status, project_title, project_description, proposed_amount, proposed_currency
  from public.proposals p join public.projects j on j.id = p.project_id
  where p.id = p_proposal_id for update of p, j;

  if selected_project_id is null or selected_freelancer_id <> (select auth.uid()) then
    raise exception 'Selected proposal not found.' using errcode = '42501';
  end if;
  if not (select public.vibora_is_approved_freelancer()) then
    raise exception 'Freelancer account approval is required to confirm this project.' using errcode = '42501';
  end if;
  if current_status <> 'awaiting_freelancer' then
    raise exception 'This project is no longer waiting for your response.' using errcode = '55000';
  end if;
  if not exists (select 1 from public.proposals p where p.id = p_proposal_id and p.status = 'client_selected') then
    raise exception 'This proposal is no longer waiting for your response.' using errcode = '55000';
  end if;

  if not p_accept then
    update public.proposals set status = 'declined', declined_by = 'freelancer', declined_at = now(), updated_at = now() where id = p_proposal_id;
    update public.projects set status = 'open', updated_at = now() where id = selected_project_id;
    return selected_project_id;
  end if;

  update public.proposals set status = 'accepted', updated_at = now() where id = p_proposal_id;
  update public.proposals set status = 'declined', updated_at = now()
    where project_id = selected_project_id and id <> p_proposal_id and status = 'submitted';
  update public.projects set status = 'in_progress', updated_at = now() where id = selected_project_id;

  select coalesce(nullif(btrim(pr.display_name), ''), nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''), nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email, '@', 1), 'Vibora client'), coalesce(u.email, '')
    into client_name, client_email
  from auth.users u left join public.profiles pr on pr.id = u.id where u.id = project_owner_id;

  insert into public.freelancer_clients (freelancer_id, name, email)
  values (selected_freelancer_id, left(client_name, 100), left(client_email, 254))
  returning id into client_record_id;

  insert into public.freelancer_work (freelancer_id, client_id, title, description, status, is_public, amount, currency, source_project_id)
  values (selected_freelancer_id, client_record_id, left(project_title, 120), left(project_description, 2000), 'in_progress', false, proposed_amount, proposed_currency, selected_project_id)
  on conflict (source_project_id) where source_project_id is not null do nothing;

  return selected_project_id;
end;
$$;
revoke all on function public.confirm_vibora_proposal(uuid, boolean) from public, anon;
grant execute on function public.confirm_vibora_proposal(uuid, boolean) to authenticated;

create or replace function public.decline_vibora_proposal(p_proposal_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  selected_project_id uuid;
  project_owner_id uuid;
  current_status text;
  current_proposal_status text;
begin
  select p.project_id, j.client_id, j.status, p.status
    into selected_project_id, project_owner_id, current_status, current_proposal_status
  from public.proposals p join public.projects j on j.id = p.project_id
  where p.id = p_proposal_id for update of p, j;

  if selected_project_id is null or project_owner_id <> (select auth.uid()) then
    raise exception 'Proposal not found.' using errcode = '42501';
  end if;
  if current_status not in ('open', 'awaiting_freelancer') or current_proposal_status not in ('submitted', 'client_selected') then
    raise exception 'This proposal can no longer be declined.' using errcode = '55000';
  end if;
  update public.proposals set status = 'declined', declined_by = 'client', declined_at = now(), updated_at = now() where id = p_proposal_id;
  if current_proposal_status = 'client_selected' then
    update public.projects set status = 'open', updated_at = now() where id = selected_project_id;
  end if;
  return selected_project_id;
end;
$$;
revoke all on function public.decline_vibora_proposal(uuid) from public, anon;
grant execute on function public.decline_vibora_proposal(uuid) to authenticated;

create or replace function public.vibora_notify_proposal_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  project_owner uuid;
  project_title text;
  recipient uuid;
  heading text;
begin
  select j.client_id, j.title into project_owner, project_title from public.projects j where j.id = new.project_id;
  if tg_op = 'INSERT' then
    perform public.vibora_notify(project_owner, 'proposal_received', 'A freelancer sent a proposal', left(project_title, 100));
  elsif old.status is distinct from new.status then
    if new.status = 'client_selected' then
      recipient := new.freelancer_id; heading := 'Client selected your proposal';
    elsif new.status = 'accepted' then
      recipient := project_owner; heading := 'Freelancer confirmed your project';
    elsif new.status = 'declined' and old.status = 'client_selected' then
      recipient := project_owner; heading := 'Freelancer declined the invitation';
    elsif new.status = 'declined' then
      recipient := new.freelancer_id; heading := 'Client declined your proposal';
    end if;
    if recipient is not null then perform public.vibora_notify(recipient, 'proposal_update', heading, left(project_title, 100)); end if;
  end if;
  return new;
end;
$$;

