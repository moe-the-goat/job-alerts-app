-- Public board observations only. No applicant data, embedding, verdict or user ID.
-- Shards consume only their own collection. A failed board never replays stale roles.
begin;
create table if not exists public.employer_boards (
  board text primary key,
  batch text not null,
  checked_at timestamptz not null,
  last_success timestamptz,
  status text not null check (status in ('ok','empty','filtered','blocked','limited','failed','unsupported','deferred')),
  retry_at timestamptz,
  digest text,
  listings jsonb not null default '[]' check (jsonb_typeof(listings) = 'array')
);

create table if not exists public.employer_openings (
  board text references public.employer_boards(board) on delete cascade,
  canonical_url text,
  title text not null,
  location text,
  first_publication text,
  first_seen timestamptz not null,
  last_seen timestamptz not null,
  description_hash text not null,
  evidence jsonb not null,
  primary key (board, canonical_url)
);
create index if not exists employer_openings_age on public.employer_openings(last_seen);
alter table public.employer_boards enable row level security;
alter table public.employer_openings enable row level security;
revoke all on public.employer_boards, public.employer_openings from public, anon, authenticated;
grant select, insert, update, delete on public.employer_boards, public.employer_openings to service_role;

-- Replace the current snapshot and record observations together. A late or
-- repeated request cannot roll back a newer snapshot or extend its lifetime.
create or replace function public.observe_employer_board(
  p_board text, p_batch text, p_at timestamptz, p_status text,
  p_retry timestamptz, p_digest text, p_rows jsonb
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  success boolean := p_status in ('ok','empty','filtered');
begin
  if success and p_rows is null then
    select listings into strict p_rows from public.employer_boards
      where board = p_board and digest = p_digest for update;
  elsif success then
    -- Some boards refresh publication dates on every edit. A known
    -- requisition keeps its first reported publication in the shard view too.
    select coalesce(jsonb_agg(
      case when o.first_publication is not null then
        jsonb_set(j,'{date_posted}',to_jsonb(o.first_publication))
      else j end order by position
    ),'[]'::jsonb) into p_rows
    from jsonb_array_elements(p_rows) with ordinality as items(j,position)
    left join public.employer_openings o on o.board = p_board
      and o.canonical_url = j->>'canonical_url';
  end if;
  insert into public.employer_boards as b
    (board,batch,checked_at,last_success,status,retry_at,digest,listings)
  values (p_board,p_batch,p_at,case when success then p_at end,p_status,p_retry,
          p_digest,case when success then p_rows else '[]'::jsonb end)
  on conflict (board) do update set
    batch = excluded.batch, checked_at = excluded.checked_at,
    last_success = coalesce(excluded.last_success,b.last_success),
    status = excluded.status, retry_at = excluded.retry_at,
    digest = case when success then excluded.digest else b.digest end,
    listings = case when success then excluded.listings else b.listings end
  where b.checked_at < excluded.checked_at;
  if not found then return; end if;

  if success then
    insert into public.employer_openings as o
      (board,canonical_url,title,location,first_publication,first_seen,last_seen,description_hash,evidence)
    select p_board,j->>'canonical_url',j->>'title',j->>'location',nullif(j->>'date_posted',''),
           p_at,p_at,j->>'description_hash',j->'evidence'
    from jsonb_array_elements(p_rows) j
    on conflict (board,canonical_url) do update set
      title = excluded.title, location = excluded.location,
      first_publication = coalesce(o.first_publication,excluded.first_publication),
      last_seen = excluded.last_seen, description_hash = excluded.description_hash,
      evidence = excluded.evidence;
  end if;
  -- Record absence as absence, never as proof of closure. Age out metadata
  -- and removed boards. Drop cached text earlier on prolonged failures.
  delete from public.employer_openings where last_seen < now() - interval '90 days';
  delete from public.employer_boards where checked_at < now() - interval '90 days';
  update public.employer_boards set listings = '[]', digest = null
    where last_success < now() - interval '7 days' and digest is not null;
end;
$$;
revoke all on function public.observe_employer_board(text,text,timestamptz,text,timestamptz,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.observe_employer_board(text,text,timestamptz,text,timestamptz,text,jsonb)
  to service_role;
notify pgrst, 'reload schema';
commit;
