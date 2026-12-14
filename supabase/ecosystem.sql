-- Vibora 7-System Ecosystem: transparent milestones, AI resume studio, and retention snapshots.
-- Apply after supabase/schema.sql and supabase/marketplace.sql.

grant usage on schema public to anon, authenticated, service_role;

create table if not exists public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  freelancer_id uuid references auth.users(id) on delete set null,
  title text not null,
  description text not null default '',
  weight_percent integer not null default 25 check (weight_percent between 1 and 100),
  progress_percent integer not null default 0 check (progress_percent between 0 and 100),
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'in_review', 'approved')),
  amount_paise bigint not null default 0 check (amount_paise >= 0),
  due_date date,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists project_milestones_project_idx on public.project_milestones(project_id, created_at);
create index if not exists project_milestones_members_idx on public.project_milestones(client_id, freelancer_id);

alter table public.project_milestones enable row level security;
revoke all on public.project_milestones from anon;
grant select on public.project_milestones to authenticated;
grant select, insert, update, delete on public.project_milestones to service_role;

drop policy if exists "Project members read milestones" on public.project_milestones;
create policy "Project members read milestones"
  on public.project_milestones for select to authenticated
  using ((select auth.uid()) = client_id or (select auth.uid()) = freelancer_id);

create table if not exists public.freelancer_resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null default '',
  headline text not null default '',
  email text not null default '',
  phone text not null default '',
  location text not null default '',
  linkedin_url text not null default '',
  summary text not null default '',
  experience jsonb not null default '[]'::jsonb,
  skills text[] not null default '{}',
  education jsonb not null default '[]'::jsonb,
  template_id text not null default 'modern' check (template_id in ('modern', 'editorial', 'obsidian')),
  ats_score integer not null default 0 check (ats_score between 0 and 100),
  score_breakdown jsonb not null default '{}'::jsonb,
  recommended_keywords text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.freelancer_resumes enable row level security;
revoke all on public.freelancer_resumes from anon;
grant select, insert, update on public.freelancer_resumes to authenticated;
grant select, insert, update, delete on public.freelancer_resumes to service_role;

drop policy if exists "Users manage their own resume" on public.freelancer_resumes;
create policy "Users manage their own resume"
  on public.freelancer_resumes for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'project_milestones'
  ) then
    alter publication supabase_realtime add table public.project_milestones;
  end if;
exception
  when undefined_object then null;
end
$$;
