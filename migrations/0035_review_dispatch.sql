-- Apply after 0034. Nothing runs until the worker is explicitly enabled.
-- Service-role only. No keys, prompt text or user identifiers in capacity events.
alter table public.runs add column if not exists pending_reviews integer;
alter table public.runs add column if not exists review_retry_at timestamptz;
create table if not exists public.review_calls (
  id uuid primary key,
  scope text not null check(scope in ('groq','workers','public_text','public_embedding')),
  model text not null,
  started timestamptz not null default clock_timestamp(),
  units bigint not null check(units>0),
  outcome text not null default 'reserved',
  finished timestamptz
);
create index if not exists review_calls_window on public.review_calls(scope,started desc);
create table if not exists public.review_circuits (
  scope text primary key,
  hold_until timestamptz not null default '-infinity',
  failures integer not null default 0,
  disabled boolean not null default false
);
-- Only model verdict fields needed for rescoring. Never a whole CV or feedback prompt.
create table if not exists public.review_decisions (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  fingerprint text not null check(length(fingerprint)=64),
  decision jsonb not null check(jsonb_typeof(decision)='object' and pg_column_size(decision)<32768),
  expires timestamptz not null,
  primary key(user_id,fingerprint)
);
create index if not exists review_decisions_expiry on public.review_decisions(expires);
create table if not exists public.review_work (
  run_id bigint primary key references public.runs(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  created timestamptz not null default now(),
  retry_at timestamptz not null default now(),
  lease uuid not null,
  leased_until timestamptz not null,
  delivering boolean not null default false,
  remaining int not null check(remaining>=0),
  payload jsonb not null check(jsonb_typeof(payload)='object')
);
create index if not exists review_work_due on public.review_work(retry_at,created);
alter table public.review_calls enable row level security;
alter table public.review_circuits enable row level security;
alter table public.review_decisions enable row level security;
alter table public.review_work enable row level security;
revoke all on public.review_calls, public.review_circuits, public.review_decisions, public.review_work from public, anon, authenticated;
grant select, insert, update, delete on public.review_calls, public.review_circuits, public.review_decisions, public.review_work to service_role;

create or replace function public.check_review_owner() returns trigger language plpgsql
security invoker set search_path='' as $$
begin
  if not exists(select 1 from public.runs where id=new.run_id and user_id=new.user_id and status='running')
    then raise exception 'Expected a running search owned by this profile'; end if;
  update public.runs set pending_reviews=new.remaining,
    review_retry_at=case when new.leased_until<=clock_timestamp() then new.retry_at end
    where id=new.run_id and user_id=new.user_id and status='running';
  if not found then raise exception 'Search was cancelled'; end if;
  return new;
end $$;
drop trigger if exists review_owner on public.review_work;
create trigger review_owner before insert or update on public.review_work
for each row execute function public.check_review_owner();

create or replace function public.clear_finished_review() returns trigger language plpgsql
security invoker set search_path='' as $$
begin
  if old.status='running' and new.status<>'running' then
    delete from public.review_work where run_id=new.id;
    new.pending_reviews:=null;
    new.review_retry_at:=null;
  end if;
  return new;
end $$;
drop trigger if exists clear_finished_review on public.runs;
create trigger clear_finished_review before update of status on public.runs
for each row execute function public.clear_finished_review();

create or replace function public.reserve_review_call(p_id uuid,p_scope text,p_model text,p_units bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  t timestamptz; cutoff timestamptz; next_day timestamptz;
  per_min integer; minute_units bigint; per_day integer; daily_units bigint; spacing interval;
  n int; used bigint; first_call timestamptz; last_call timestamptz; guard public.review_circuits;
begin
  if p_units is null or p_units<1 or p_model is null or length(p_model)>96 then raise exception 'Invalid reservation'; end if;
  case p_scope
    when 'groq' then per_min:=8; minute_units:=6400; per_day:=80; daily_units:=160000; spacing:='7.5 seconds';
    when 'workers' then per_min:=12; minute_units:=8000000000; per_day:=100000; daily_units:=8000000000; spacing:='5 seconds';
    when 'public_text' then per_min:=12; minute_units:=200000; per_day:=400; daily_units:=80000000; spacing:='5 seconds';
    when 'public_embedding' then per_min:=60; minute_units:=24000; per_day:=800; daily_units:=19200000; spacing:='1 second';
    else raise exception 'Unknown scope';
  end case;
  insert into public.review_circuits(scope) values(p_scope) on conflict do nothing;
  select * into guard from public.review_circuits where scope=p_scope for update;
  t:=clock_timestamp();
  if guard.disabled then return jsonb_build_object('wait',3600,'reason','disabled'); end if;
  if guard.hold_until>t then return jsonb_build_object('wait',ceil(extract(epoch from guard.hold_until-t)),'reason','cooldown'); end if;
  if p_units>minute_units then return jsonb_build_object('wait',3600,'reason','oversize'); end if;
  if p_scope='groq' then cutoff:=t-interval '24 hours';
  elsif p_scope='workers' then cutoff:=date_trunc('day',t at time zone 'UTC') at time zone 'UTC'; next_day:=cutoff+interval '24 hours';
  else cutoff:=date_trunc('day',t at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles';
    next_day:=((cutoff at time zone 'America/Los_Angeles')+interval '1 day') at time zone 'America/Los_Angeles';
  end if;
  select count(*),coalesce(sum(units),0),min(started) into n,used,first_call
    from public.review_calls where scope=p_scope and started>=cutoff;
  if n>=per_day or used+p_units>daily_units then
    return jsonb_build_object('wait',greatest(1,ceil(extract(epoch from coalesce(next_day,first_call+interval '24 hours')-t))),'reason','daily');
  end if;
  select count(*),coalesce(sum(units),0),min(started),max(started) into n,used,first_call,last_call
    from public.review_calls where scope=p_scope and started>t-interval '60 seconds';
  if n>=per_min or used+p_units>minute_units or last_call+spacing>t then
    return jsonb_build_object('wait',greatest(1,ceil(extract(epoch from (case when n>=per_min or used+p_units>minute_units then first_call+interval '60 seconds' else last_call+spacing end)-t))),'reason','minute');
  end if;
  insert into public.review_calls(id,scope,model,units,started) values(p_id,p_scope,p_model,p_units,t);
  if guard.failures>=3 then update public.review_circuits set hold_until=t+interval '2 minutes' where scope=p_scope; end if;
  return jsonb_build_object('allowed',true);
end $$;

create or replace function public.finish_review_call(p_id uuid,p_units bigint,p_outcome text,p_delay integer)
returns boolean language plpgsql security invoker set search_path='' as $$
declare s text; t timestamptz:=clock_timestamp();
begin
  if p_outcome not in ('ok','transient','quota','invalid','disabled','refused') or p_delay<0 then raise exception 'Invalid outcome'; end if;
  select scope into s from public.review_calls where id=p_id;
  if not found then return false; end if;
  perform 1 from public.review_circuits where scope=s for update;
  update public.review_calls set finished=t,outcome=p_outcome,
    units=case when p_units>0 then p_units else units end
    where id=p_id and finished is null;
  if not found then return false; end if;
  update public.review_circuits set
    disabled=disabled or p_outcome='disabled' or (p_outcome='invalid' and failures>=2),
    hold_until=case when p_outcome='ok' and failures>=3 and hold_until=(
      select started+interval '2 minutes' from public.review_calls where id=p_id)
      then t else greatest(hold_until,t+make_interval(secs=>greatest(p_delay,
       case when failures>=2 and p_outcome in ('invalid','transient') then 300 else 0 end))) end,
    failures=case when p_outcome='ok' then 0 else failures+1 end
    where scope=s;
  return true;
end $$;
revoke all on function public.reserve_review_call(uuid,text,text,bigint), public.finish_review_call(uuid,bigint,text,integer) from public,anon,authenticated;
grant execute on function public.reserve_review_call(uuid,text,text,bigint), public.finish_review_call(uuid,bigint,text,integer) to service_role;
