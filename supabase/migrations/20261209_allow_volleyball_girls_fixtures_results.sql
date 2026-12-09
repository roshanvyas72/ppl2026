-- Allow Girls' Volleyball as an independent sport category in fixture and result records.
ALTER TABLE public.ppl_fixtures
  DROP CONSTRAINT IF EXISTS ppl_fixtures_sport_check;
ALTER TABLE public.ppl_fixtures
  ADD CONSTRAINT ppl_fixtures_sport_check
  CHECK (sport IN ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls'));

ALTER TABLE public.ppl_results
  DROP CONSTRAINT IF EXISTS ppl_results_sport_check;
ALTER TABLE public.ppl_results
  ADD CONSTRAINT ppl_results_sport_check
  CHECK (sport IN ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls'));
