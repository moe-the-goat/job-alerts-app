-- One optional, private ranking history. Existing preference RLS controls the switch.
alter table public.preferences
  -- Cover ten scheduled intervals, rounded up to the next 30-day block.
  add column if not exists learning_window_days int generated always as
    (30 * (1 + (frequency_hours * 10) / 720)) stored,
  add column if not exists search_learning_enabled boolean not null default true,
  add column if not exists learning_revision uuid not null default gen_random_uuid(),
  add column if not exists learning_changed_at timestamptz not null default now();

create table if not exists public.search_learning_runs (
  run_id bigint primary key references public.runs(id) on delete cascade,
  user_id uuid not null references public.preferences(user_id) on delete cascade,
  revision uuid not null,
  created_at timestamptz not null default now(),
  healthy boolean not null,
  moves integer not null check (moves between 0 and 3),
  signals jsonb not null check (jsonb_typeof(signals) = 'object' and octet_length(signals::text) <= 65536)
);
create index if not exists learning_history on public.search_learning_runs(user_id, created_at desc);
alter table public.search_learning_runs enable row level security;
revoke all on public.search_learning_runs from public, anon, authenticated;
grant select,insert,delete on public.search_learning_runs to service_role;
grant select (run_id,user_id,revision,created_at,healthy,moves) on public.search_learning_runs to authenticated;
drop policy if exists learning_progress on public.search_learning_runs;
create policy learning_progress on public.search_learning_runs for select to authenticated
  using (user_id = auth.uid());

create or replace function public.validate_learning_run() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.preferences p join public.runs r on r.user_id=p.user_id
    where p.user_id=new.user_id and r.id=new.run_id and r.status='success'
      and r.email_status is distinct from 'failed'
      and p.search_learning_enabled and p.learning_revision=new.revision
      and r.started_at >= p.learning_changed_at and r.started_at >= now()-interval '30 days'
    for update of p;
  if not found then raise exception 'Inactive or stale learning run'; end if;
  new.created_at := now();
  delete from public.search_learning_runs h using public.preferences p
    where h.user_id=p.user_id and h.created_at < now()-p.learning_window_days*interval '1 day';
  return new;
end;
$$;
revoke all on function public.validate_learning_run() from public,anon,authenticated;
drop trigger if exists validate_learning_run on public.search_learning_runs;
create trigger validate_learning_run before insert on public.search_learning_runs
  for each row execute function public.validate_learning_run();

-- A pause preserves the previous observations. A reset or profile edit makes
-- them unusable, including for any worker still processing the old inputs.
create or replace function public.revise_search_learning() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.learning_revision is distinct from old.learning_revision or
    (new.paths,new.experience_level,new.preference_note,new.api_hours_old,
     new.willing_to_travel,new.willing_to_relocate,new.needs_visa_sponsorship)
    is distinct from
    (old.paths,old.experience_level,old.preference_note,old.api_hours_old,
     old.willing_to_travel,old.willing_to_relocate,old.needs_visa_sponsorship) then
    delete from public.search_learning_runs where user_id=old.user_id;
    new.learning_revision := gen_random_uuid();
    new.learning_changed_at := clock_timestamp();
  elsif new.search_learning_enabled is distinct from old.search_learning_enabled then
    new.learning_changed_at := clock_timestamp();
  else
    new.learning_changed_at := old.learning_changed_at;
  end if;
  return new;
end;
$$;
revoke all on function public.revise_search_learning() from public,anon,authenticated;
drop trigger if exists revise_search_learning on public.preferences;
create trigger revise_search_learning before update on public.preferences
  for each row execute function public.revise_search_learning();

create or replace function public.invalidate_search_learning() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.preferences set learning_revision=gen_random_uuid()
    where user_id=case when tg_op='DELETE' then old.user_id else new.user_id end;
  return null;
end;
$$;
revoke all on function public.invalidate_search_learning() from public,anon,authenticated;
drop trigger if exists reset_learning_on_profile on public.profiles;
create trigger reset_learning_on_profile after update of cv_text,github_summary on public.profiles
  for each row when ((old.cv_text,old.github_summary) is distinct from (new.cv_text,new.github_summary))
  execute function public.invalidate_search_learning();
drop trigger if exists reset_learning_on_search on public.search_queries;
create trigger reset_learning_on_search after insert or update or delete on public.search_queries
  for each row execute function public.invalidate_search_learning();
-- Return only the selected owner's fresh, unscored public links. Never expose
-- raw query statistics, feedback, or another user's learning history.
create or replace function public.discovery_leads(target_run bigint)
returns table (title text, company text, location text, url text, term text)
language sql stable security definer set search_path = '' as $$
  select j->>'title', j->>'company', j->>'location', j->>'url', j->>'term'
  from public.search_learning_runs h join public.preferences p on p.user_id=h.user_id
  cross join lateral jsonb_array_elements(h.signals->'leads') j
  where h.user_id=auth.uid() and h.run_id=target_run and h.revision=p.learning_revision
    and h.healthy and p.search_learning_enabled and (j->>'expires')::timestamptz > now()
    and not exists (
      select 1 from public.feedback f where f.user_id=h.user_id and
        ((f.feedback_type='block_company' and lower(trim(f.company))=lower(trim(j->>'company')))
         or f.job_url=j->>'url'))
  limit 3
$$;
revoke all on function public.discovery_leads(bigint) from public, anon;
grant execute on function public.discovery_leads(bigint) to authenticated;
notify pgrst, 'reload schema';
