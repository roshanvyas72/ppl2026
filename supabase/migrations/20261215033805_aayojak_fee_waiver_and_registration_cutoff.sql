-- PPL-2026: waive fees for the Aayojak team and close public entry/edit paths
-- Cutoff is 16 Dec 2026 00:00 IST (15 Dec 2026 18:30 UTC).
-- This migration was applied to the live Supabase project before being committed here.

CREATE OR REPLACE FUNCTION public.ppl_is_aayojak_village(p_village text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $function$
  SELECT regexp_replace(
    lower(coalesce(p_village, '')),
    '[[:space:][:punct:]_-]+',
    '',
    'g'
  ) IN (
    'mehrokaguda',
    'meherokaguda',
    'मेहरोंकागुड़ा',
    'मेहरोकागुड़ा',
    'मेहरोंकागुडा',
    'मेहरोकागुडा'
  );
$function$;

ALTER TABLE public.ppl_entry_reservations
  DROP COLUMN entry_fee;

ALTER TABLE public.ppl_entry_reservations
  ADD COLUMN entry_fee integer GENERATED ALWAYS AS (
    CASE
      WHEN public.ppl_is_aayojak_village(village) THEN 0
      WHEN sport = 'Cricket' THEN 1100
      WHEN sport = 'Volleyball' THEN 500
      WHEN sport = 'Shooting Ball' THEN 500
      WHEN sport = 'Volleyball-Girls' THEN 0
      ELSE NULL
    END
  ) STORED;

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
  v_signature text;
  v_pattern text;
  v_match_count integer;
BEGIN
  v_definition := pg_get_functiondef(
    'public.ppl_sync_team_entry_to_ledger()'::regprocedure
  );
  v_pattern := 'v_fee\s*:=\s*case new\.sport\s+when ''Cricket'' then 1100\s+when ''Volleyball'' then 500\s+when ''Shooting Ball'' then 500\s+else 0\s+end;';
  SELECT count(*) INTO v_match_count
  FROM regexp_matches(v_definition, v_pattern, 'g');
  IF v_match_count <> 1 THEN
    RAISE EXCEPTION 'Expected one ledger fee calculation, found %.', v_match_count;
  END IF;
  v_updated := regexp_replace(
    v_definition,
    v_pattern,
    'v_fee := case when public.ppl_is_aayojak_village(new.village) then 0 else case new.sport
    when ''Cricket'' then 1100
    when ''Volleyball'' then 500
    when ''Shooting Ball'' then 500
    else 0
  end end;',
    'g'
  );
  EXECUTE v_updated;

  v_definition := pg_get_functiondef(
    'public.ppl_admin_entry_create(text,text,text,text,text,text)'::regprocedure
  );
  v_pattern := '''entry_fee'',case p_sport\s+when ''Cricket'' then 1100 when ''Volleyball'' then 500\s+when ''Shooting Ball'' then 500 else 0 end';
  SELECT count(*) INTO v_match_count
  FROM regexp_matches(v_definition, v_pattern, 'g');
  IF v_match_count <> 1 THEN
    RAISE EXCEPTION 'Expected one provisional-entry audit fee calculation, found %.', v_match_count;
  END IF;
  v_updated := regexp_replace(
    v_definition,
    v_pattern,
    '''entry_fee'',case when public.ppl_is_aayojak_village(v_village) then 0 else case p_sport
      when ''Cricket'' then 1100 when ''Volleyball'' then 500
      when ''Shooting Ball'' then 500 else 0 end end',
    'g'
  );
  EXECUTE v_updated;

  FOREACH v_signature IN ARRAY ARRAY[
    'public.ppl_submit_team(text,text,text,text,text,text,jsonb)',
    'public.ppl_captain_edit_load(text,text)',
    'public.ppl_captain_edit_team(text,text,jsonb,jsonb)'
  ]
  LOOP
    v_definition := pg_get_functiondef(v_signature::regprocedure);
    v_pattern := E'\nbegin\n';
    SELECT count(*) INTO v_match_count
    FROM regexp_matches(v_definition, v_pattern, 'g');
    IF v_match_count <> 1 THEN
      RAISE EXCEPTION 'Expected one function body start in %, found %.',
        v_signature, v_match_count;
    END IF;
    v_updated := regexp_replace(
      v_definition,
      v_pattern,
      E'\nbegin\n  if now() >= timestamptz ''2026-12-16 00:00:00+05:30'' and not public.ppl_is_admin() then\n    raise exception ''Team registration and captain edits closed after 15 December 2026 at 11:59 PM IST.'';\n  end if;\n',
      'g'
    );
    EXECUTE v_updated;
  END LOOP;
END
$migration$;
