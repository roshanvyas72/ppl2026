-- If a full team is linked to an existing provisional entry with no village,
-- inherit the village from the submitted team so generated entry_fee is accurate.
DO $migration$
DECLARE
  v_definition text;
  v_updated text;
  v_pattern text;
  v_match_count integer;
BEGIN
  v_definition := pg_get_functiondef(
    'public.ppl_sync_team_entry_to_ledger()'::regprocedure
  );
  v_pattern := 'set linked_team_id = new\.id,\s*roster_received_at = coalesce\(roster_received_at, new\.created_at, now\(\)\)\s*where id = v_entry_id;';
  SELECT count(*) INTO v_match_count
  FROM regexp_matches(v_definition, v_pattern, 'g');
  IF v_match_count <> 1 THEN
    RAISE EXCEPTION 'Expected one provisional-link update in team ledger trigger, found %.', v_match_count;
  END IF;
  v_updated := regexp_replace(
    v_definition,
    v_pattern,
    'set linked_team_id = new.id,
        village = coalesce(village, new.village),
        roster_received_at = coalesce(roster_received_at, new.created_at, now())
    where id = v_entry_id;',
    'g'
  );
  EXECUTE v_updated;
END
$migration$;
