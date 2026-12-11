-- Project reviews, reports, and in-app notifications.
-- Apply after schema.sql and marketplace.sql in the Supabase SQL Editor.

create table if not exists public.project_reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  reviewee_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null check (char_length(btrim(comment)) between 10 and 1200),
  created_at timestamptz not null default now(),
  unique (project_id, reviewer_id),
  check (reviewer_id <> reviewee_id)
);
create index if not exists project_reviews_reviewee_created_idx on public.project_reviews (reviewee_id, created_at desc);

create table if not exists public.project_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('payment', 'conduct', 'scope', 'communication', 'safety', 'other')),
  details text not null check (char_length(btrim(details)) between 30 and 2000),
  status text not null default 'open' check (status in ('open', 'triaged', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (reporter_id <> target_user_id)
);
create index if not exists project_reports_status_created_idx on public.project_reports (status, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('proposal_received', 'proposal_update', 'project_message', 'project_completed')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 300),
  href text not null default '/projects' check (href = '/projects'),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_recipient_created_idx on public.notifications (recipient_id, created_at desc);

alter table public.project_reviews enable row level security;
alter table public.project_reports enable row level security;
alter table public.notifications enable row level security;
revoke all on public.project_reviews from anon, authenticated;
revoke all on public.project_reports from anon, authenticated;
revoke all on public.notifications from anon, authenticated;
grant select on public.project_reviews to authenticated;
grant insert (project_id, reviewer_id, reviewee_id, rating, comment) on public.project_reviews to authenticated;
grant select, insert on public.project_reports to authenticated;
-- The Vercel master-admin service reads report counts and triages reports.
-- RLS bypass does not replace the table privilege, so grant only these actions.
grant select, update on public.project_reports to service_role;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.vibora_project_other_member(p_project_id uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select case
    when j.client_id = (select auth.uid()) then (select p.freelancer_id from public.proposals p where p.project_id = j.id and p.status = 'accepted' limit 1)
    when exists (select 1 from public.proposals p where p.project_id = j.id and p.freelancer_id = (select auth.uid()) and p.status = 'accepted') then j.client_id
    else null
  end
  from public.projects j where j.id = p_project_id;
$$;
revoke all on function public.vibora_project_other_member(uuid) from public, anon;
grant execute on function public.vibora_project_other_member(uuid) to authenticated;

create or replace function public.vibora_review_target(p_project_id uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select public.vibora_project_other_member(j.id)
  from public.projects j
  where j.id = p_project_id and j.status = 'completed'
    and (j.client_id = (select auth.uid()) or exists (
      select 1 from public.proposals p where p.project_id = j.id and p.freelancer_id = (select auth.uid()) and p.status = 'accepted'
    ));
$$;
revoke all on function public.vibora_review_target(uuid) from public, anon;
grant execute on function public.vibora_review_target(uuid) to authenticated;

drop policy if exists "Project members read their reviews" on public.project_reviews;
create policy "Project members read their reviews" on public.project_reviews for select to authenticated
  using (reviewer_id = (select auth.uid()) or reviewee_id = (select auth.uid()));
drop policy if exists "Completed project members submit one review" on public.project_reviews;
create policy "Completed project members submit one review" on public.project_reviews for insert to authenticated
  with check (reviewer_id = (select auth.uid()) and reviewee_id = (select public.vibora_review_target(project_id)));

drop policy if exists "Reporters read their own reports" on public.project_reports;
create policy "Reporters read their own reports" on public.project_reports for select to authenticated
  using (reporter_id = (select auth.uid()));
drop policy if exists "Project members report each other" on public.project_reports;
create policy "Project members report each other" on public.project_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and target_user_id = (select public.vibora_project_other_member(project_id)));

drop policy if exists "Users read their notifications" on public.notifications;
create policy "Users read their notifications" on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));
drop policy if exists "Users mark their notifications read" on public.notifications;
create policy "Users mark their notifications read" on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

create or replace function public.vibora_public_freelancer_ratings()
returns table (freelancer_id uuid, average_rating numeric, review_count bigint)
language sql stable security definer set search_path = ''
as $$
  select r.reviewee_id, round(avg(r.rating)::numeric, 2), count(*)
  from public.project_reviews r
  join public.profiles p on p.id = r.reviewee_id and p.role = 'freelancer'
  group by r.reviewee_id;
$$;
revoke all on function public.vibora_public_freelancer_ratings() from public;
grant execute on function public.vibora_public_freelancer_ratings() to anon, authenticated, service_role;

create or replace function public.vibora_notify(recipient uuid, kind text, heading text, message text)
returns void language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, event_type, title, body)
  values (recipient, kind, left(heading, 120), left(message, 300));
$$;
revoke all on function public.vibora_notify(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.vibora_notify_proposal_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  project_owner uuid;
  project_title text;
begin
  select j.client_id, j.title into project_owner, project_title from public.projects j where j.id = new.project_id;
  if tg_op = 'INSERT' then
    perform public.vibora_notify(project_owner, 'proposal_received', 'A freelancer sent a proposal', left(project_title, 100));
  elsif old.status is distinct from new.status and new.status in ('accepted', 'declined') then
    perform public.vibora_notify(new.freelancer_id, 'proposal_update',
      case when new.status = 'accepted' then 'Your proposal was selected' else 'Project proposal update' end,
      left(project_title, 100));
  end if;
  return new;
end;
$$;
drop trigger if exists vibora_proposal_notifications on public.proposals;
create trigger vibora_proposal_notifications after insert or update of status on public.proposals
  for each row execute function public.vibora_notify_proposal_event();

create or replace function public.vibora_notify_message_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  project_owner uuid;
  recipient uuid;
begin
  select j.client_id into project_owner from public.projects j where j.id = new.project_id;
  if project_owner = new.sender_id then
    select p.freelancer_id into recipient from public.proposals p where p.project_id = new.project_id and p.status = 'accepted' limit 1;
  else
    recipient := project_owner;
  end if;
  if recipient is not null then
    perform public.vibora_notify(recipient, 'project_message', 'New project message', 'Your project partner sent you a message.');
  end if;
  return new;
end;
$$;
drop trigger if exists vibora_message_notifications on public.project_messages;
create trigger vibora_message_notifications after insert on public.project_messages
  for each row execute function public.vibora_notify_message_event();

create or replace function public.vibora_notify_completed_project()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare freelancer uuid;
begin
  if old.status is distinct from new.status and new.status = 'completed' then
    select p.freelancer_id into freelancer from public.proposals p where p.project_id = new.id and p.status = 'accepted' limit 1;
    if freelancer is not null then
      perform public.vibora_notify(freelancer, 'project_completed', 'Project marked complete', left(new.title, 100));
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists vibora_project_completion_notifications on public.projects;
create trigger vibora_project_completion_notifications after update of status on public.projects
  for each row execute function public.vibora_notify_completed_project();

create or replace function public.complete_vibora_project(p_project_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare current_status text;
begin
  select j.status into current_status from public.projects j
    where j.id = p_project_id and j.client_id = (select auth.uid()) for update;
  if current_status is null then raise exception 'Project not found.' using errcode = '42501'; end if;
  if current_status <> 'in_progress' then raise exception 'Only an in-progress project can be completed.' using errcode = '55000'; end if;
  update public.projects set status = 'completed', updated_at = now() where id = p_project_id;
  return p_project_id;
end;
$$;
revoke all on function public.complete_vibora_project(uuid) from public, anon;
grant execute on function public.complete_vibora_project(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    execute 'alter publication supabase_realtime add table public.notifications';
  end if;
end;
$$;
