-- Private settings inherit the existing owner-only preference policies.
-- Store only vendor and tenant. Never persist a referral, URL or credential.
alter table public.preferences add column if not exists followed_boards text[] not null default '{}'
  check (cardinality(followed_boards) <= 3
     and coalesce(array_ndims(followed_boards),1) = 1
     and array_position(followed_boards,null) is null
     and position(',' in array_to_string(followed_boards,'')) = 0
     and array_to_string(followed_boards,',') !~ '[.][.]'
     and (cardinality(followed_boards)=0 or
          array_to_string(followed_boards,',') ~ '^((ashby|greenhouse|lever):[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79})(,(ashby|greenhouse|lever):[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}){0,2}$'));
drop trigger if exists boards_changed on public.preferences;
create trigger boards_changed before update of followed_boards on public.preferences
  for each row when (old.followed_boards is distinct from new.followed_boards)
  execute function public.country_changed();
