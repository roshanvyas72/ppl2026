-- Treat a player/mobile match as a duplicate only within the same sport.
-- Participation in multiple PPL sports is permitted.

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
  v_signature text;
  v_pattern text;
  v_replacement text;
  v_match_count integer;
BEGIN
  -- New public registrations: cross-team matches must be in the same sport.
  v_definition := pg_get_functiondef(
    'public.ppl_submit_team(text,text,text,text,text,text,jsonb)'::regprocedure
  );
  v_pattern := 'where t\.status\s*<>\s*''Rejected''';
  SELECT count(*) INTO v_match_count
  FROM regexp_matches(v_definition, v_pattern, 'g');
  IF v_match_count <> 1 THEN
    RAISE EXCEPTION 'Expected one public-registration duplicate check, found %.', v_match_count;
  END IF;
  v_updated := regexp_replace(
    v_definition,
    v_pattern,
    'where t.status <> ''Rejected'' and t.sport = p_sport',
    'g'
  );
  EXECUTE v_updated;

  -- Other registration/edit paths use the registered team's sport.
  FOREACH v_signature IN ARRAY ARRAY[
    'public.ppl_admin_add_players_to_team(uuid,jsonb)',
    'public.ppl_admin_review_team_change(uuid,text)',
    'public.ppl_captain_edit_team(text,text,jsonb,jsonb)'
  ]
  LOOP
    v_definition := pg_get_functiondef(v_signature::regprocedure);
    v_pattern := 'and other_team\.status\s*<>\s*''Rejected''';
    SELECT count(*) INTO v_match_count
    FROM regexp_matches(v_definition, v_pattern, 'g');
    IF v_match_count <> 1 THEN
      RAISE EXCEPTION 'Expected one cross-team duplicate check in %, found %.',
        v_signature, v_match_count;
    END IF;
    v_updated := regexp_replace(
      v_definition,
      v_pattern,
      'and other_team.status <> ''Rejected'' and other_team.sport = v_team.sport',
      'g'
    );
    EXECUTE v_updated;
  END LOOP;

  -- Do not show historical pending flags when the matched player belongs to
  -- another sport. Same-sport matches and same-roster checks remain reviewable.
  v_definition := pg_get_functiondef(
    'public.ppl_admin_duplicate_flags(uuid)'::regprocedure
  );
  v_pattern := 'where f\.resolution\s*=\s*''Pending''';
  SELECT count(*) INTO v_match_count
  FROM regexp_matches(v_definition, v_pattern, 'g');
  IF v_match_count <> 1 THEN
    RAISE EXCEPTION 'Expected one pending duplicate queue filter, found %.', v_match_count;
  END IF;
  v_updated := regexp_replace(
    v_definition,
    v_pattern,
    'where f.resolution = ''Pending'' and mt.sport = t.sport',
    'g'
  );
  EXECUTE v_updated;
END
$migration$;

-- Resolve old cross-sport false positives without deleting their audit trail.
WITH cleared AS (
  UPDATE public.ppl_duplicate_flags f
  SET resolution = 'Cleared',
      reviewed_at = now(),
      reviewed_by = NULL
  FROM public.ppl_teams submitted_team,
       public.ppl_players matched_player,
       public.ppl_teams matched_team
  WHERE f.registration_team_id = submitted_team.id
    AND f.matched_player_id = matched_player.id
    AND matched_player.team_id = matched_team.id
    AND submitted_team.sport <> matched_team.sport
    AND f.resolution = 'Pending'
  RETURNING f.registration_team_id
),
grouped AS (
  SELECT registration_team_id, count(*) AS cleared_count
  FROM cleared
  GROUP BY registration_team_id
)
INSERT INTO public.ppl_audit(admin_user, action, team_id, details)
SELECT
  NULL,
  'duplicate_cross_sport_auto_cleared',
  registration_team_id,
  jsonb_build_object(
    'cleared_count', cleared_count,
    'reason', 'Cross-sport participation is permitted; duplicate checks are restricted to the same sport.'
  )
FROM grouped;

-- Keep each team's warning flag aligned with any remaining same-sport pending cases.
UPDATE public.ppl_teams t
SET duplicate_review = EXISTS (
  SELECT 1
  FROM public.ppl_duplicate_flags f
  WHERE f.registration_team_id = t.id
    AND f.resolution = 'Pending'
)
WHERE t.duplicate_review IS DISTINCT FROM EXISTS (
  SELECT 1
  FROM public.ppl_duplicate_flags f
  WHERE f.registration_team_id = t.id
    AND f.resolution = 'Pending'
);
