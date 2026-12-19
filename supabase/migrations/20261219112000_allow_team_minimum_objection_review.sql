-- Team-level objection cards use record_type='team' and case_type='team_minimum_not_met'.
-- Committee decisions are stored independently of any individual player row.
ALTER TABLE public.ppl_pargana_player_reviews
  DROP CONSTRAINT IF EXISTS ppl_pargana_player_reviews_record_type_check;

ALTER TABLE public.ppl_pargana_player_reviews
  ADD CONSTRAINT ppl_pargana_player_reviews_record_type_check
  CHECK (record_type IN ('player','captain','team'));

ALTER TABLE public.ppl_pargana_player_reviews
  DROP CONSTRAINT IF EXISTS ppl_pargana_player_reviews_case_type_check;

ALTER TABLE public.ppl_pargana_player_reviews
  ADD CONSTRAINT ppl_pargana_player_reviews_case_type_check
  CHECK (case_type IN (
    'pargana_mismatch',
    'village_mapping_unverified',
    'manual_objection',
    'village_team_mismatch',
    'team_minimum_not_met'
  ));
