-- Allow organisers to save review decisions for automatic village-team eligibility cases.
-- Existing Pargana and manual objection review types remain unchanged.
ALTER TABLE public.ppl_pargana_player_reviews
  DROP CONSTRAINT IF EXISTS ppl_pargana_player_reviews_case_type_check;

ALTER TABLE public.ppl_pargana_player_reviews
  ADD CONSTRAINT ppl_pargana_player_reviews_case_type_check
  CHECK (case_type IN (
    'pargana_mismatch',
    'village_mapping_unverified',
    'manual_objection',
    'village_team_mismatch'
  ));
