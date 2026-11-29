-- PPL knockout brackets are organiser-managed. Do not auto-advance winners or BYE teams.
DROP TRIGGER IF EXISTS ppl_fixtures_advance_bye ON public.ppl_fixtures;
DROP TRIGGER IF EXISTS ppl_results_advance_match ON public.ppl_results;

DROP FUNCTION IF EXISTS public.ppl_advance_bye();
DROP FUNCTION IF EXISTS public.ppl_advance_match_result();
