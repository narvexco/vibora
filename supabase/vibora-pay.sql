-- Vibora Pay preferences: save only a private UPI ID (VPA) for the signed-in owner.
-- Run after supabase/freelancer-workspace.sql. This does not collect funds or link a bank.

create table if not exists public.vibora_payment_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  account_role text not null check (account_role in ('client', 'freelancer')),
  upi_vpa text check (
    upi_vpa is null or (
      char_length(upi_vpa) between 6 and 120
      and upi_vpa ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,30}$'
    )
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.vibora_payment_preferences enable row level security;
revoke all on public.vibora_payment_preferences from public, anon;
grant select, insert, update, delete on public.vibora_payment_preferences to authenticated;
grant select, insert, update, delete on public.vibora_payment_preferences to service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'vibora_payment_preferences'
      and policyname = 'Owners manage their own UPI preference'
  ) then
    create policy "Owners manage their own UPI preference"
      on public.vibora_payment_preferences
      for all to authenticated
      using (
        user_id = (select auth.uid())
        and exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid()) and p.role = account_role
        )
        and (
          account_role = 'client'
          or (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active'
        )
      )
      with check (
        user_id = (select auth.uid())
        and exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid()) and p.role = account_role
        )
        and (
          account_role = 'client'
          or (select auth.jwt() -> 'app_metadata' ->> 'vibora_account_status') = 'Active'
        )
      );
  end if;
end
$$;

-- Keep existing freelancer UPI preferences if the earlier version of this migration was used.
do $$
begin
  if to_regclass('public.freelancer_payout_preferences') is not null then
    execute $migrate$
      insert into public.vibora_payment_preferences (user_id, account_role, upi_vpa)
      select freelancer_id, 'freelancer', upi_vpa
      from public.freelancer_payout_preferences
      on conflict (user_id) do nothing
    $migrate$;
  end if;
end
$$;

comment on table public.vibora_payment_preferences is
  'Stores only a user-owned UPI VPA preference. It is not a bank link, cash wallet, payment method token, or payout account.';
