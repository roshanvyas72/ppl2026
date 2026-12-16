-- PPL 2026: apply organiser-confirmed village naming and Pargana corrections.
-- Confirmed by the organiser:
--   * अमलावद is canonical; आमलवाद and अमलवाद are accepted Hindi aliases.
--   * पालसोड़ा / Palasoda belongs to Malwa, not Mohta.
--
-- Keep this as a forward migration so already-deployed databases receive the
-- correction without rewriting the historical seed migration.

BEGIN;

-- Palasoda was mistakenly seeded under both Mohta and Malwa. Remove only the
-- Mohta entry; retain the Malwa entry as the single authoritative mapping.
DELETE FROM public.ppl_pargana_village_map
WHERE pargana_code = 'MOH'
  AND village_name_hi = 'पालसोड़ा'
  AND 'Palasoda' = ANY(village_aliases);

UPDATE public.ppl_pargana_village_map
SET village_name_hi = 'पालसोड़ा',
    village_aliases = ARRAY['Palasoda']::text[],
    subdivision_en = NULL,
    subdivision_hi = NULL
WHERE pargana_code = 'MAL'
  AND village_name_hi = 'पालसोड़ा';

-- Ensure the Malwa mapping is present even if the original seed row was
-- missing on a database that was provisioned from a partial import.
INSERT INTO public.ppl_pargana_village_map
  (pargana_code, pargana_name_en, pargana_name_hi,
   subdivision_en, subdivision_hi, village_name_hi, village_aliases, sort_order)
SELECT
  'MAL', 'Malwa', 'मालवा', NULL, NULL, 'पालसोड़ा',
  ARRAY['Palasoda']::text[], 58
WHERE NOT EXISTS (
  SELECT 1
  FROM public.ppl_pargana_village_map
  WHERE pargana_code = 'MAL'
    AND village_name_hi = 'पालसोड़ा'
);

-- Amlavad is a Malwa subdivision and is also accepted as a village-name
-- entry for matching purposes. The approved Hindi spellings are aliases,
-- while अमलावद remains the canonical Hindi spelling.
INSERT INTO public.ppl_pargana_village_map
  (pargana_code, pargana_name_en, pargana_name_hi,
   subdivision_en, subdivision_hi, village_name_hi, village_aliases, sort_order)
SELECT
  'MAL', 'Malwa', 'मालवा', 'Amlavad', 'अमलावद', 'अमलावद',
  ARRAY['Amlavad', 'आमलवाद', 'अमलवाद']::text[], 80
WHERE NOT EXISTS (
  SELECT 1
  FROM public.ppl_pargana_village_map
  WHERE pargana_code = 'MAL'
    AND village_name_hi = 'अमलावद'
    AND 'आमलवाद' = ANY(village_aliases)
    AND 'अमलवाद' = ANY(village_aliases)
);

-- Standardise already-saved Hindi variants in team and player village fields.
-- English Amlavad is already the approved English spelling and is left intact.
UPDATE public.ppl_teams
SET village = 'अमलावद'
WHERE btrim(village) IN ('आमलवाद', 'अमलवाद');

UPDATE public.ppl_players
SET village = 'अमलावद'
WHERE btrim(village) IN ('आमलवाद', 'अमलवाद');

COMMIT;
