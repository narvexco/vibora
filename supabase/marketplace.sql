-- Vibora client projects and freelancer proposals.
-- Apply after schema.sql in the Supabase SQL Editor.
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 5 and 120),
  description text not null check (char_length(btrim(description)) between 30 and 5000),
  category text not null check (category in ('Design', 'Development', 'Writing', 'Marketing', 'Video', 'Other')),
  budget_min numeric(12,2) not null check (budget_min >= 0),
  budget_max numeric(12,2) not null check (budget_max >= budget_min and budget_max > 0),
  currency text not null default 'INR' check (currency in ('INR', 'USD', 'EUR', 'GBP')),
  deadline date,
  status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.proposals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  freelancer_id uuid not null references auth.users(id) on delete cascade,
  cover_note text not null check (char_length(btrim(cover_note)) between 30 and 3000),
  proposed_amount numeric(12,2) not null check (proposed_amount > 0),
  currency text not null default 'INR' check (currency in ('INR', 'USD', 'EUR', 'GBP')),
  delivery_days integer not null check (delivery_days between 1 and 3650),
  status text not null default 'submitted' check (status in ('submitted', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, freelancer_id)
);

create table if not exists public.project_messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 3000),
  created_at timestamptz not null default now()
);

create index if not exists projects_open_created_idx on public.projects (created_at desc) where status = 'open';
create index if not exists projects_client_created_idx on public.projects (client_id, created_at desc);
create index if not exists proposals_project_created_idx on public.proposals (project_id, created_at desc);
create index if not exists proposals_freelancer_created_idx on public.proposals (freelancer_id, created_at desc);
create index if not exists project_messages_project_created_idx on public.project_messages (project_id, created_at desc);

create or replace function public.vibora_is_approved_freelancer()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'freelancer'
      and (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active'
  );
$$;
revoke all on function public.vibora_is_approved_freelancer() from public, anon;
grant execute on function public.vibora_is_approved_freelancer() to authenticated;

create or replace function public.vibora_has_accepted_proposal(p_project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.proposals p
    where p.project_id = p_project_id and p.freelancer_id = (select auth.uid()) and p.status = 'accepted');
$$;
revoke all on function public.vibora_has_accepted_proposal(uuid) from public, anon;
grant execute on function public.vibora_has_accepted_proposal(uuid) to authenticated;

create or replace function public.vibora_is_project_member(p_project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.projects j
    where j.id = p_project_id and j.client_id = (select auth.uid()))
    or (select public.vibora_has_accepted_proposal(p_project_id));
$$;
revoke all on function public.vibora_is_project_member(uuid) from public, anon;
grant execute on function public.vibora_is_project_member(uuid) to authenticated;

alter table public.projects enable row level security;
alter table public.proposals enable row level security;
alter table public.project_messages enable row level security;
revoke all on public.projects from anon;
revoke all on public.proposals from anon;
revoke all on public.project_messages from anon;
grant select on public.projects to authenticated;
-- Master-admin API reads these records through the server-only service_role.
-- RLS bypass does not replace SQL table privileges.
grant select on public.projects to service_role;
grant insert (client_id, title, description, category, budget_min, budget_max, currency, deadline) on public.projects to authenticated;
grant update (title, description, category, budget_min, budget_max, currency, deadline) on public.projects to authenticated;
grant select on public.proposals to authenticated;
grant select on public.proposals to service_role;
grant insert (project_id, freelancer_id, cover_note, proposed_amount, currency, delivery_days) on public.proposals to authenticated;
grant update (status) on public.proposals to authenticated;
grant select, insert on public.project_messages to authenticated;

drop policy if exists "Clients create their own projects" on public.projects;
create policy "Clients create their own projects" on public.projects for insert to authenticated
  with check (client_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'client'
  ));

drop policy if exists "Clients and eligible freelancers read projects" on public.projects;
create policy "Clients and eligible freelancers read projects" on public.projects for select to authenticated
  using (
    client_id = (select auth.uid())
    or ((select public.vibora_is_approved_freelancer()) and (
      status = 'open' or (select public.vibora_has_accepted_proposal(projects.id))
    ))
  );

drop policy if exists "Clients update their own projects" on public.projects;
create policy "Clients update their own projects" on public.projects for update to authenticated
  using (client_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'client'
  ))
  with check (client_id = (select auth.uid()));

drop policy if exists "Eligible freelancers submit proposals" on public.proposals;
create policy "Eligible freelancers submit proposals" on public.proposals for insert to authenticated
  with check (
    freelancer_id = (select auth.uid()) and (select public.vibora_is_approved_freelancer())
    and exists (select 1 from public.projects p where p.id = project_id
      and p.status = 'open' and p.client_id <> (select auth.uid()))
  );

drop policy if exists "Freelancers and project owners read proposals" on public.proposals;
create policy "Freelancers and project owners read proposals" on public.proposals for select to authenticated
  using (freelancer_id = (select auth.uid()) or exists (
    select 1 from public.projects p where p.id = project_id and p.client_id = (select auth.uid())
  ));

drop policy if exists "Freelancers withdraw their own proposals" on public.proposals;
create policy "Freelancers withdraw their own proposals" on public.proposals for update to authenticated
  using (freelancer_id = (select auth.uid()) and status = 'submitted')
  with check (freelancer_id = (select auth.uid()) and status = 'withdrawn');

drop policy if exists "Project members read project messages" on public.project_messages;
create policy "Project members read project messages" on public.project_messages for select to authenticated
  using ((select public.vibora_is_project_member(project_id)));

drop policy if exists "Project members send project messages" on public.project_messages;
create policy "Project members send project messages" on public.project_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and (select public.vibora_is_project_member(project_id)));

create or replace function public.accept_vibora_proposal(p_proposal_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  selected_project_id uuid;
  project_owner_id uuid;
  current_status text;
begin
  select p.project_id, j.client_id, j.status
    into selected_project_id, project_owner_id, current_status
  from public.proposals p join public.projects j on j.id = p.project_id
  where p.id = p_proposal_id for update of p, j;

  if selected_project_id is null or project_owner_id <> (select auth.uid()) then
    raise exception 'Proposal not found.' using errcode = '42501';
  end if;
  if current_status <> 'open' then
    raise exception 'This project is no longer open.' using errcode = '55000';
  end if;

  update public.proposals
    set status = case when id = p_proposal_id then 'accepted' else 'declined' end, updated_at = now()
    where project_id = selected_project_id and status = 'submitted';
  update public.projects set status = 'in_progress', updated_at = now()
    where id = selected_project_id;
  return selected_project_id;
end;
$$;
revoke all on function public.accept_vibora_proposal(uuid) from public, anon;
grant execute on function public.accept_vibora_proposal(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'project_messages'
    ) then
    execute 'alter publication supabase_realtime add table public.project_messages';
  end if;
end;
$$;

-- This atomic hire-selection action checks project ownership and does not move money.
