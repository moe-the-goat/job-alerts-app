-- Temporary public employer names awaiting verification. No user, vacancy,
-- search, application URL or CV data. Enrollment uses employer_boards.
begin;
create table if not exists public.employer_leads (
    slug text primary key check (length(slug) between 3 and 100),
    company text not null check (length(company) between 3 and 100),
    hint text check (hint ~ '^(ashby|greenhouse|lever):[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$'
                     and position('..' in hint) = 0),
    created_at timestamptz not null default now(),
    retry_at timestamptz not null default now()
);
alter table public.employer_leads enable row level security;
revoke all on public.employer_leads from public, anon, authenticated;
grant select, insert, update, delete on public.employer_leads to service_role;
create index if not exists employer_leads_due on public.employer_leads(retry_at, slug);
notify pgrst, 'reload schema';
commit;
