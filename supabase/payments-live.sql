-- Enable live-mode transactions and freelancer UPI payout tracking on payment_transactions.
-- Apply after supabase/payments.sql and supabase/vibora-pay.sql.

alter table public.payment_transactions
  drop constraint if exists payment_transactions_mode_check;

alter table public.payment_transactions
  add constraint payment_transactions_mode_check check (mode in ('test', 'live'));

alter table public.payment_transactions
  add column if not exists payout_status text not null default 'unreleased'
    check (payout_status in ('unreleased', 'queued', 'processed', 'failed'));

alter table public.payment_transactions
  add column if not exists payout_upi_vpa text;

alter table public.payment_transactions
  add column if not exists payout_reference text;

alter table public.payment_transactions
  add column if not exists payout_released_at timestamptz;
