-- PPL 2026: retain audit history while allowing team deletion.
-- Run once in the existing Supabase project.
-- When a team is deleted, preserve its audit entries and detach their team_id.

alter table public.ppl_audit
  drop constraint if exists ppl_audit_team_id_fkey;

alter table public.ppl_audit
  add constraint ppl_audit_team_id_fkey
  foreign key (team_id)
  references public.ppl_teams(id)
  on delete set null;

