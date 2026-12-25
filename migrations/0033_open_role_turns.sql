-- Private, bounded history of older employer postings admitted per run.
-- No text, CV fields, URLs or scores. This is not delivery suppression.
create table if not exists public.open_role_turns (
  run_id bigint primary key references public.runs(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  admitted text[] not null check (cardinality(admitted) between 1 and 10),
  scored text[] not null check (scored <@ admitted and cardinality(scored) <= 10),
  created_at timestamptz not null default now()
);
create index if not exists open_role_turns_history
  on public.open_role_turns (user_id, created_at desc, run_id desc);
alter table public.open_role_turns enable row level security;
revoke all on public.open_role_turns from public, anon, authenticated;
grant select, insert, delete on public.open_role_turns to service_role;

create or replace function public.check_open_role_turn() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.runs
                 where id = new.run_id and user_id = new.user_id and status = 'success') then
    raise exception 'Expected a successful run belonging to this user';
  end if;
  delete from public.open_role_turns where created_at < now() - interval '30 days';
  return new;
end;
$$;
revoke all on function public.check_open_role_turn() from public, anon, authenticated;
drop trigger if exists check_open_role_turn on public.open_role_turns;
create trigger check_open_role_turn before insert on public.open_role_turns
  for each row execute function public.check_open_role_turn();
notify pgrst, 'reload schema';
