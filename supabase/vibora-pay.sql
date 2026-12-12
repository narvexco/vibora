-- Vibora Pay: freelancer's private payout preference, not bank-account storage.
-- Apply after supabase/freelancer-workspace.sql.
-- Live payment collection and payouts still require an approved payment provider,
-- provider-hosted KYC/onboarding, and production credentials.

create table if not exists public.freelancer_payout_preferences (
  freelancer_id uuid primary key references auth.users(id) on delete cascade,
  upi_vpa text check (
    upi_vpa is null or (
      char_length(upi_vpa) between 6 and 120
      and upi_vpa ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,30}$'
    )
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.freelancer_payout_preferences enable row level security;
revoke all on public.freelancer_payout_preferences from public, anon;
grant select, insert, update, delete on public.freelancer_payout_preferences to authenticated;

drop policy if exists "Freelancers manage their own payout preference" on public.freelancer_payout_preferences;
create policy "Freelancers manage their own payout preference"
  on public.freelancer_payout_preferences
  for all to authenticated
  using (
    freelancer_id = (select auth.uid())
    and (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active'
  )
  with check (
    freelancer_id = (select auth.uid())
    and (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active'
  );

comment on table public.freelancer_payout_preferences is
  'Stores only an owner-controlled UPI VPA preference. Bank credentials, UPI PINs, OTPs, and provider tokens are never stored here.';
