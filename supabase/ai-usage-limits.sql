-- Durable AI request limits shared by Vercel serverless instances.
-- Apply in Supabase SQL Editor before enabling paid AI_API_KEY usage.

create table if not exists public.ai_usage_limits (
  bucket_key text primary key check (bucket_key ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0)
);
create index if not exists ai_usage_limits_window_idx
  on public.ai_usage_limits (window_started_at);

alter table public.ai_usage_limits enable row level security;
revoke all on public.ai_usage_limits from public, anon, authenticated;

create or replace function public.consume_vibora_ai_limit(
  p_bucket_key text,
  p_maximum integer,
  p_window_seconds integer
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  current_count integer;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'Service role required.' using errcode = '42501';
  end if;
  if p_bucket_key is null or p_bucket_key !~ '^[a-f0-9]{64}$'
    or p_maximum is null or p_maximum not between 1 and 100
    or p_window_seconds is null or p_window_seconds not between 60 and 86400 then
    raise exception 'Invalid AI limit request.' using errcode = '22023';
  end if;

  insert into public.ai_usage_limits (bucket_key, window_started_at, request_count)
  values (p_bucket_key, pg_catalog.now(), 1)
  on conflict (bucket_key) do update set
    window_started_at = case
      when public.ai_usage_limits.window_started_at <= pg_catalog.now() - (p_window_seconds * interval '1 second')
        then pg_catalog.now()
      else public.ai_usage_limits.window_started_at
    end,
    request_count = case
      when public.ai_usage_limits.window_started_at <= pg_catalog.now() - (p_window_seconds * interval '1 second')
        then 1
      else public.ai_usage_limits.request_count + 1
    end
  returning request_count into current_count;

  -- Opportunistically prune a bounded batch of expired buckets.
  if pg_catalog.random() < 0.02 then
    delete from public.ai_usage_limits
    where bucket_key in (
      select bucket_key from public.ai_usage_limits
      where window_started_at < pg_catalog.now() - interval '7 days'
      order by window_started_at limit 250
    );
  end if;
  return current_count <= p_maximum;
end;
$$;
revoke all on function public.consume_vibora_ai_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_vibora_ai_limit(text, integer, integer) to service_role;
