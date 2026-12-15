-- A Girls team entered directly by an administrator has no captain Supabase
-- account. The captain's mobile-derived edit key remains stored separately.
-- Do not assign the current organiser user as the captain_user.

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
  v_pattern text;
  v_count integer;
BEGIN
  v_definition := pg_get_functiondef(
    'public.ppl_admin_create_girls_team_pending_roster(text,text,text,text,text)'::regprocedure
  );
  v_pattern := 'VALUES\s*\(\s*auth\.uid\(\),\s*''Volleyball-Girls''';
  SELECT count(*) INTO v_count
  FROM regexp_matches(v_definition,v_pattern,'g');
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected one Girls team owner value in create RPC, found %.',v_count;
  END IF;
  v_updated := regexp_replace(
    v_definition,
    v_pattern,
    'VALUES (NULL, ''Volleyball-Girls''',
    'g'
  );
  EXECUTE v_updated;
END
$migration$;
