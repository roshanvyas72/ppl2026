-- Correct Pargana village mapping:
-- Madaar is a distinct village under Girwa.
-- Khroda is a common misspelling/alias for Kheroda under Navaniya.

UPDATE public.ppl_pargana_village_map
SET village_aliases = ARRAY(
  SELECT DISTINCT alias
  FROM unnest(coalesce(village_aliases,ARRAY[]::text[]) || ARRAY['Khroda','khroda']) AS alias
)
WHERE pargana_code='NAV'
  AND village_name_hi='खेरोदा';

INSERT INTO public.ppl_pargana_village_map (
  pargana_code,
  pargana_name_en,
  pargana_name_hi,
  subdivision_en,
  subdivision_hi,
  village_name_hi,
  village_aliases,
  sort_order
)
SELECT
  'GIR',
  'Girwa',
  'गिर्वा',
  NULL,
  NULL,
  'मदार',
  ARRAY['Madaar','Madar','मदार','मादार']::text[],
  coalesce((
    SELECT max(sort_order)+1
    FROM public.ppl_pargana_village_map
    WHERE pargana_code='GIR'
  ),1)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.ppl_pargana_village_map m
  WHERE m.pargana_code='GIR'
    AND (
      m.village_name_hi IN ('मदार','मादार')
      OR EXISTS (
        SELECT 1
        FROM unnest(coalesce(m.village_aliases,ARRAY[]::text[])) a
        WHERE lower(a) IN ('madaar','madar','मदार','मादार')
      )
    )
);
