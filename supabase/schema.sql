-- Vibora user profiles: roles are assigned only at registration and cannot be
-- changed through the public client. Master access belongs in auth app_metadata.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('client', 'freelancer')),
  display_name text not null default '',
  workspace_name text not null default '',
  created_at timestamptz not null default now()
);

grant usage on schema public to anon, authenticated, service_role;
alter table public.profiles enable row level security;
revoke all on public.profiles from anon;
grant select on public.profiles to authenticated;
grant update (display_name, workspace_name) on public.profiles to authenticated;
grant select, insert, update on public.profiles to service_role;

drop policy if exists "Profiles are readable by their owner" on public.profiles;
create policy "Profiles are readable by their owner"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Profiles are editable by their owner" on public.profiles;
create policy "Profiles are editable by their owner"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create or replace function public.create_vibora_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role text := new.raw_user_meta_data ->> 'role';
begin
  if requested_role is null or requested_role not in ('client', 'freelancer') then
    requested_role := 'client';
  end if;
  insert into public.profiles (id, role, display_name, workspace_name)
  values (
    new.id,
    requested_role,
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    coalesce(new.raw_user_meta_data ->> 'workspace_name', '')
  );
  return new;
end;
$$;

drop trigger if exists on_vibora_user_created on auth.users;
create trigger on_vibora_user_created
  after insert on auth.users
  for each row execute procedure public.create_vibora_profile();
