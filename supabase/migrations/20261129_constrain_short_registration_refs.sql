ALTER TABLE public.ppl_teams
  ALTER COLUMN registration_ref SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ppl_teams_registration_ref_uidx
  ON public.ppl_teams(registration_ref);
