-- Private freelancer workspace data. Apply in Supabase SQL Editor after schema.sql.
-- The freelancer_id owner column is checked on every operation via RLS.

create table if not exists public.freelancer_clients (
  id uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  email text not null default '' check (char_length(email) <= 254),
  company text not null default '' check (char_length(company) <= 120),
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, freelancer_id)
);

create table if not exists public.freelancer_work (
  id uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid,
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  is_public boolean not null default false,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  currency text not null default 'INR' check (currency in ('INR', 'USD', 'EUR', 'GBP')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, freelancer_id),
  constraint freelancer_work_client_owner foreign key (client_id, freelancer_id)
    references public.freelancer_clients(id, freelancer_id) on delete set null (client_id)
);

alter table public.freelancer_work add column if not exists is_public boolean not null default false;

create table if not exists public.freelancer_charges (
  id uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid,
  work_id uuid,
  description text not null check (char_length(description) between 1 and 160),
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'INR' check (currency in ('INR', 'USD', 'EUR', 'GBP')),
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'overdue')),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint freelancer_charges_client_owner foreign key (client_id, freelancer_id)
    references public.freelancer_clients(id, freelancer_id) on delete set null (client_id),
  constraint freelancer_charges_work_owner foreign key (work_id, freelancer_id)
    references public.freelancer_work(id, freelancer_id) on delete set null (work_id)
);

create index if not exists freelancer_clients_owner_created_idx
  on public.freelancer_clients (freelancer_id, created_at desc);
create index if not exists freelancer_work_owner_created_idx
  on public.freelancer_work (freelancer_id, created_at desc);
create index if not exists freelancer_charges_owner_created_idx
  on public.freelancer_charges (freelancer_id, created_at desc);

alter table public.freelancer_clients enable row level security;
alter table public.freelancer_work enable row level security;
alter table public.freelancer_charges enable row level security;

grant select, insert, update, delete on public.freelancer_clients to authenticated;
grant select, insert, update, delete on public.freelancer_work to authenticated;
grant select, insert, update, delete on public.freelancer_charges to authenticated;
-- The master-admin API reads only project status and charge totals.
-- Client records and notes remain unavailable through this service query.
grant select (freelancer_id, status) on public.freelancer_work to service_role;
grant select (freelancer_id, amount, status, created_at, currency) on public.freelancer_charges to service_role;

drop policy if exists "Freelancers manage their own clients" on public.freelancer_clients;
create policy "Freelancers manage their own clients" on public.freelancer_clients
  for all to authenticated
  using ((select auth.uid()) = freelancer_id and (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active')
  with check ((select auth.uid()) = freelancer_id and (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active');

drop policy if exists "Freelancers manage their own work" on public.freelancer_work;
create policy "Freelancers manage their own work" on public.freelancer_work
  for all to authenticated
  using ((select auth.uid()) = freelancer_id and (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active')
  with check ((select auth.uid()) = freelancer_id and (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active');

drop policy if exists "Freelancers manage their own charges" on public.freelancer_charges;
create policy "Freelancers manage their own charges" on public.freelancer_charges
  for all to authenticated
  using ((select auth.uid()) = freelancer_id and (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active')
  with check ((select auth.uid()) = freelancer_id and (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active');

-- Fallback profile creation uses the service role only after confirmed sign-in.
grant insert on public.profiles to service_role;
