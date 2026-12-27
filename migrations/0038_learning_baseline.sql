-- Pin the original learning revision. Migration 0037 assigned this single
-- transaction timestamp to existing preferences in production. Later changes
-- cannot prove there was no reset, so they must never re-import old history.
create table if not exists public.learning_seed_owners (
  user_id uuid primary key references public.preferences(user_id) on delete cascade,
  revision uuid not null,
  cutoff timestamptz not null
);
alter table public.learning_seed_owners enable row level security;
revoke all on public.learning_seed_owners from public, anon, authenticated;
grant select on public.learning_seed_owners to service_role;
insert into public.learning_seed_owners(user_id, revision, cutoff)
  select user_id, learning_revision, learning_changed_at from public.preferences
  where learning_changed_at = timestamptz '2026-12-27 02:59:08.747395+00'
  on conflict (user_id) do nothing;

-- Only the worker can read candidates. Never copy a CV, reaction or job
-- into a second store. Apply current exclusions and expiration on every read.
create or replace view public.learning_seed_candidates with (security_invoker=true) as
select b.user_id, b.revision, r.id as run_id, r.started_at, j.id, j.job_url, j.title,
       j.company, j.location, j.description_excerpt,
       substring(j.ai_verdict from 'Remote hiring area includes ([[:alpha:] -]+)\.') as remote_country,
       coalesce(j.ai_verdict ~* '(The posting advertises worldwide remote work|The employer explicitly describes this role as globally remote|The title and workplace field both specify global remote work|The employer lists a worldwide home-based role)',false) as worldwide
from public.learning_seed_owners b
join public.preferences p on p.user_id=b.user_id and p.learning_revision=b.revision
join public.runs r on r.user_id=b.user_id
join public.job_results j on j.run_id=r.id and j.user_id=b.user_id
where p.search_learning_enabled
  and r.started_at < b.cutoff and r.started_at >= now()-p.learning_window_days*interval '1 day'
  and r.status='success' and r.email_status is distinct from 'failed' and r.ai_evaluated>0
  and j.ai_evaluated and j.is_valid and j.logistics_fit=100
  and j.match_percentage>=70 and j.tech_fit>=70 and j.experience_fit>=60
  and not j.suspicious and not j.pre_flagged_low_quality
  and j.job_url like 'https://%' and nullif(trim(j.company),'') is not null
  and length(j.description_excerpt)>=100
  and not exists (select from public.search_learning_runs h where h.run_id=r.id)
  and not exists (select from public.feedback f where f.user_id=b.user_id and
    ((f.job_url=j.job_url and f.feedback_type in ('not_relevant','wrong_location','block_company'))
      or (f.feedback_type='block_company' and lower(trim(f.company))=lower(trim(j.company)))));
revoke all on public.learning_seed_candidates from public,anon,authenticated;
grant select on public.learning_seed_candidates to service_role;
notify pgrst, 'reload schema';
