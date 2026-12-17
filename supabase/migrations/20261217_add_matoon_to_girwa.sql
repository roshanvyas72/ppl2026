-- Add Matoon (मटून) as a distinct village under Girwa.
-- Do not merge it with Madun (मदुण), which is already a separate map row.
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
  'मटून',
  ARRAY['Matoon','matoon','Mattoon','mattoon','मटून','मातून']::text[],
  COALESCE((
    SELECT MAX(sort_order) + 1
    FROM public.ppl_pargana_village_map
    WHERE pargana_code = 'GIR'
  ), 1)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.ppl_pargana_village_map v
  WHERE v.pargana_code = 'GIR'
    AND (
      v.village_name_hi = 'मटून'
      OR EXISTS (
        SELECT 1
        FROM unnest(v.village_aliases) AS alias
        WHERE lower(alias) IN ('matoon','mattoon','मटून','मातून')
      )
    )
);
