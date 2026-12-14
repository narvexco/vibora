-- Vibora Pay: add UPI bank detection metadata, direct bank account linking,
-- and server-side service_role read access for payouts.
-- Apply after supabase/vibora-pay.sql.

grant select, update on public.vibora_payment_preferences to service_role;

alter table public.vibora_payment_preferences
  add column if not exists upi_bank_name text,
  add column if not exists upi_verified_name text,
  add column if not exists bank_account_holder text,
  add column if not exists bank_name text,
  add column if not exists bank_branch text,
  add column if not exists bank_ifsc text check (bank_ifsc is null or bank_ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  add column if not exists bank_account_last4 text check (bank_account_last4 is null or bank_account_last4 ~ '^[0-9]{4}$'),
  add column if not exists razorpay_fund_account_id text,
  add column if not exists bank_linked_at timestamptz;
