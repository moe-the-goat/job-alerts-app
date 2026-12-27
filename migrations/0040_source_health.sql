-- Counts only. The existing runs policies scope these to the owner and admins.
alter table public.runs add column if not exists search_counts jsonb
  check (jsonb_typeof(search_counts) = 'object' and octet_length(search_counts::text) <= 1024);

-- Shared operational state contains a host only, never queries or profile IDs.
create table if not exists public.source_health (
  host text primary key check (host ~ '^[a-z0-9.-]{1,120}$'),
  retry_at timestamptz not null,
  lease_until timestamptz
);
alter table public.source_health enable row level security;
revoke all on public.source_health from public, authenticated, anon;
grant select, insert, update, delete on public.source_health to service_role;

-- After the wait exactly one shard can probe. A lost probe releases after 90s.
create or replace function public.source_permit(p_host text, p_wait bigint default 0)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  blocked public.source_health%rowtype;
  stamp timestamptz := clock_timestamp();
begin
  -- A denied request needs an operator to review access and clear the
  -- row. A transient failure or stale recovery must never release it.
  if p_wait > 0 or p_wait = -1 then
    insert into public.source_health(host,retry_at)
    values (p_host,case when p_wait = -1 then 'infinity'::timestamptz
                        else stamp + p_wait * interval '1 second' end)
    on conflict(host) do update set retry_at = greatest(source_health.retry_at,excluded.retry_at),
                                   lease_until = null;
  end if;
  select * into blocked from public.source_health where host=p_host for update;
  if not found then return 0; end if;
  if not isfinite(blocked.retry_at) then return 86400; end if;
  if greatest(blocked.retry_at,blocked.lease_until)>stamp then
    return ceil(extract(epoch from greatest(blocked.retry_at,blocked.lease_until)-stamp))::bigint;
  end if;
  update public.source_health set lease_until=stamp+interval '90 seconds' where host=p_host;
  return -floor(extract(epoch from stamp)*1000000)::bigint;
end;
$$;
revoke all on function public.source_permit(text,bigint) from public, authenticated, anon;
grant execute on function public.source_permit(text,bigint) to service_role;

create or replace function public.source_recovered(p_host text, p_ticket bigint)
returns void language sql security invoker set search_path = '' as $$
  delete from public.source_health where host=p_host and p_ticket < 0
    and floor(extract(epoch from lease_until - interval '90 seconds')*1000000)::bigint = -p_ticket;
$$;
revoke all on function public.source_recovered(text,bigint) from public, authenticated, anon;
grant execute on function public.source_recovered(text,bigint) to service_role;
