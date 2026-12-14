-- Phase 3: Razorpay test-mode payment ledger.
-- Apply after schema.sql, marketplace.sql, and marketplace-agreement.sql.
-- This stores payment state only. It does not provide escrow or freelancer payouts.

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users(id) on delete restrict,
  freelancer_id uuid not null references auth.users(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  proposal_id uuid not null references public.proposals(id) on delete restrict,
  provider text not null default 'razorpay' check (provider = 'razorpay'),
  request_key uuid not null,
  provider_order_id text unique,
  provider_payment_id text unique,
  amount_paise bigint not null check (amount_paise >= 100),
  currency text not null default 'INR' check (currency = 'INR'),
  mode text not null default 'test' check (mode in ('test', 'live')),
  status text not null default 'creating'
    check (status in ('creating', 'created', 'captured', 'failed', 'refunded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  captured_at timestamptz,
  unique (client_id, request_key)
);

create index if not exists payment_transactions_client_created_idx
  on public.payment_transactions (client_id, created_at desc);
create index if not exists payment_transactions_freelancer_created_idx
  on public.payment_transactions (freelancer_id, created_at desc);
create index if not exists payment_transactions_status_created_idx
  on public.payment_transactions (status, created_at desc);

alter table public.payment_transactions enable row level security;
revoke all on public.payment_transactions from anon;
revoke all on public.payment_transactions from authenticated;
grant select on public.payment_transactions to authenticated;
grant select, insert, update on public.payment_transactions to service_role;

drop policy if exists "Project participants read payment records" on public.payment_transactions;
create policy "Project participants read payment records" on public.payment_transactions
  for select to authenticated
  using (client_id = (select auth.uid()) or freelancer_id = (select auth.uid()));

create table if not exists public.payment_webhook_events (
  provider_event_id text primary key check (char_length(provider_event_id) between 1 and 128),
  event_type text not null check (char_length(event_type) between 1 and 80),
  provider_order_id text not null,
  provider_payment_id text,
  amount_paise bigint not null check (amount_paise >= 0),
  currency text not null check (currency = 'INR'),
  body_sha256 text not null check (body_sha256 ~ '^[0-9a-f]{64}$'),
  received_at timestamptz not null default now()
);
alter table public.payment_webhook_events enable row level security;
revoke all on public.payment_webhook_events from public, anon, authenticated;
grant select, insert on public.payment_webhook_events to service_role;

-- Verify the event against our order amount and record its identity in one DB transaction.
-- Only service-role API handlers can invoke this function; replayed event IDs are no-ops.
create or replace function public.vibora_apply_razorpay_event(
  p_event_id text,
  p_event_type text,
  p_provider_order_id text,
  p_provider_payment_id text,
  p_amount_paise bigint,
  p_currency text,
  p_body_sha256 text
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  tx public.payment_transactions%rowtype;
  inserted_count integer;
begin
  if (select auth.role()) <> 'service_role' then
    raise exception 'Service role required.' using errcode = '42501';
  end if;
  if p_event_type is null or p_event_type not in ('payment.captured', 'payment.failed')
    or p_currency is null or p_currency <> 'INR'
    or p_amount_paise is null or p_amount_paise < 0
    or p_provider_order_id is null
    or p_event_id is null or char_length(p_event_id) not between 1 and 128
    or p_body_sha256 is null or p_body_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid payment event.' using errcode = '22023';
  end if;

  select * into tx from public.payment_transactions
    where provider_order_id = p_provider_order_id for update;
  if not found then return 'unknown_order'; end if;
  if tx.amount_paise <> p_amount_paise or tx.currency <> p_currency then
    return 'amount_mismatch';
  end if;

  insert into public.payment_webhook_events (
    provider_event_id, event_type, provider_order_id, provider_payment_id,
    amount_paise, currency, body_sha256
  ) values (
    p_event_id, p_event_type, p_provider_order_id, p_provider_payment_id,
    p_amount_paise, p_currency, p_body_sha256
  ) on conflict (provider_event_id) do nothing;
  get diagnostics inserted_count = row_count;
  if inserted_count = 0 then return 'duplicate'; end if;

  if p_event_type = 'payment.captured' and tx.status <> 'refunded' then
    update public.payment_transactions set status = 'captured',
      provider_payment_id = coalesce(p_provider_payment_id, provider_payment_id),
      captured_at = coalesce(captured_at, now()), updated_at = now()
      where id = tx.id;
  elsif p_event_type = 'payment.failed' and tx.status in ('creating', 'created') then
    update public.payment_transactions set status = 'failed',
      provider_payment_id = coalesce(p_provider_payment_id, provider_payment_id), updated_at = now()
      where id = tx.id;
  end if;
  return 'applied';
end;
$$;
revoke all on function public.vibora_apply_razorpay_event(text, text, text, text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.vibora_apply_razorpay_event(text, text, text, text, bigint, text, text) to service_role;
