-- Existing profile RLS applies. NULL means unanswered, including every existing user.
alter table public.preferences
  add column if not exists willing_to_travel boolean,
  add column if not exists willing_to_relocate boolean,
  add column if not exists needs_visa_sponsorship boolean;
