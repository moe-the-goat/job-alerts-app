-- Apply after 0019. Each batch is an immutable counter delta. The insert
-- trigger also keeps existing per-user reports current, in one transaction.
create table if not exists public.ai_usage_batches (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid references public.profiles(user_id) on delete cascade,
  workflow text not null,
  workflow_run text,
  day date not null,
  provider text not null,
  model text not null,
  requests integer not null check(requests > 0),
  requests_failed integer not null check(requests_failed between 0 and requests),
  tokens bigint not null check(tokens >= 0),
  peak_rpm integer not null default 0,
  token_reports integer not null check(token_reports between 0 and requests),
  remaining_requests integer,
  remaining_tokens integer,
  observed_at timestamptz,
  constraint shared_collection check(user_id is not null or workflow = 'Local collection')
);
create index if not exists ai_usage_batches_day on public.ai_usage_batches(day desc, id);
alter table public.ai_usage_batches enable row level security;
revoke all on public.ai_usage_batches from public, anon, authenticated;
grant select, insert on public.ai_usage_batches to service_role;

create or replace function public.ai_usage_rollup() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.user_id is not null then
    perform public.bump_llm_usage(new.user_id,new.provider,new.model,new.day,
      new.requests,new.requests_failed,new.tokens,new.peak_rpm);
  end if;
  return new;
end;
$$;
revoke all on function public.ai_usage_rollup() from public, anon, authenticated;
drop trigger if exists usage_insert on public.ai_usage_batches;
create trigger usage_insert after insert on public.ai_usage_batches
for each row execute function public.ai_usage_rollup();

revoke execute on function public.bump_llm_usage(uuid,text,text,date,int,int,bigint,int) from public;
grant execute on function public.bump_llm_usage(uuid,text,text,date,int,int,bigint,int) to service_role;
notify pgrst, 'reload schema';
