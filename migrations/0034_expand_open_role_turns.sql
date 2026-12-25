-- Keep the ten-item worker compatible while permitting twenty admissions.
-- Migration 0033's multi-column check has the generated name open_role_turns_check.
-- Replace both checks in a single statement, retaining the scored subset rule.
alter table public.open_role_turns
  drop constraint open_role_turns_admitted_check,
  drop constraint open_role_turns_check,
  add constraint open_role_turns_admitted_check
    check (cardinality(admitted) between 1 and 20),
  add constraint open_role_turns_check
    check (scored <@ admitted and cardinality(scored) <= 20);

notify pgrst, 'reload schema';
