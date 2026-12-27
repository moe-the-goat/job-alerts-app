-- Existing users have not answered. Never infer a residence from a search.
alter table public.preferences add column if not exists home_country text
  check (home_country is null or home_country ~ '^[A-Z]{2}$');

-- Fires before revise_search_learning by trigger name. Its existing reset
-- path invalidates both historical import and ongoing observations.
create or replace function public.country_changed() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.learning_revision := gen_random_uuid();
  return new;
end;
$$;
revoke all on function public.country_changed() from public, anon, authenticated;
drop trigger if exists country_changed on public.preferences;
create trigger country_changed before update of home_country on public.preferences
  for each row when (old.home_country is distinct from new.home_country)
  execute function public.country_changed();
