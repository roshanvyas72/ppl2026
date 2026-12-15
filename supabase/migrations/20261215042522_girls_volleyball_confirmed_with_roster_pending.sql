-- Track Girls Volleyball player-list status separately from team confirmation.
-- Girls teams can be confirmed before their roster is entered; other sports keep
-- their existing confirmation and roster workflow unchanged.

ALTER TABLE public.ppl_teams
  ADD COLUMN IF NOT EXISTS player_list_received boolean NOT NULL DEFAULT true;

CREATE OR REPLACE VIEW public.ppl_public_teams AS
SELECT
  id,
  sport,
  team_name,
  village,
  captain_name,
  created_at,
  captain_father_name,
  player_list_received
FROM public.ppl_teams
WHERE status = 'Confirmed';

GRANT SELECT (player_list_received)
  ON public.ppl_teams TO anon, authenticated;

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
  v_pattern text;
  v_count integer;
BEGIN
  v_definition := pg_get_functiondef(
    'public.ppl_admin_sheet_export()'::regprocedure
  );
  v_pattern := '''status'',t\.status,\s*''duplicate_review'',t\.duplicate_review,';
  SELECT count(*) INTO v_count
  FROM regexp_matches(v_definition, v_pattern, 'g');
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected one team status block in admin export, found %.',v_count;
  END IF;
  v_updated := regexp_replace(
    v_definition,
    v_pattern,
    '''status'',t.status,
    ''player_list_received'',t.player_list_received,
    ''duplicate_review'',t.duplicate_review,',
    'g'
  );
  EXECUTE v_updated;
END
$migration$;

CREATE OR REPLACE FUNCTION public.ppl_admin_create_girls_team_pending_roster(
  p_team_name text,
  p_village text,
  p_captain_name text,
  p_captain_father_name text,
  p_captain_phone text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_phone text;
  v_team_id uuid;
  v_registration_ref text;
BEGIN
  IF NOT public.ppl_is_admin() THEN
    RAISE EXCEPTION 'Administrator access required.';
  END IF;

  v_phone := regexp_replace(trim(coalesce(p_captain_phone,'')), '[^0-9+]', '', 'g');
  IF v_phone ~ '^[6-9][0-9]{9}$' THEN
    v_phone := '+91' || v_phone;
  ELSIF v_phone ~ '^91[6-9][0-9]{9}$' THEN
    v_phone := '+' || v_phone;
  END IF;

  IF length(trim(coalesce(p_team_name,''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Team name must be between 2 and 80 characters.';
  END IF;
  IF length(trim(coalesce(p_village,''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Village must be between 2 and 80 characters.';
  END IF;
  IF length(trim(coalesce(p_captain_name,''))) NOT BETWEEN 2 AND 100 THEN
    RAISE EXCEPTION 'Captain name is required.';
  END IF;
  IF length(trim(coalesce(p_captain_father_name,''))) NOT BETWEEN 2 AND 100 THEN
    RAISE EXCEPTION 'Captain father name is required.';
  END IF;
  IF v_phone !~ '^\+91[6-9][0-9]{9}$' THEN
    RAISE EXCEPTION 'Enter a valid 10-digit Indian captain mobile number.';
  END IF;

  INSERT INTO public.ppl_teams(
    captain_user,
    sport,
    team_name,
    village,
    captain_name,
    captain_father_name,
    captain_phone,
    captain_edit_token_hash,
    status,
    confirmed_at,
    player_list_received
  )
  VALUES (
    auth.uid(),
    'Volleyball-Girls',
    trim(p_team_name),
    trim(p_village),
    trim(p_captain_name),
    trim(p_captain_father_name),
    v_phone,
    encode(digest(right(regexp_replace(v_phone, '\D', '', 'g'),10),'sha256'),'hex'),
    'Confirmed',
    now(),
    false
  )
  RETURNING id, registration_ref
  INTO v_team_id, v_registration_ref;

  INSERT INTO public.ppl_audit(admin_user,action,team_id,details)
  VALUES (
    auth.uid(),
    'girls_team_confirmed_roster_pending',
    v_team_id,
    jsonb_build_object(
      'sport','Volleyball-Girls',
      'team_name',trim(p_team_name),
      'player_list_received',false,
      'entry_fee',0
    )
  );

  RETURN jsonb_build_object(
    'team_id',v_team_id,
    'registration_ref',v_registration_ref,
    'status','Confirmed',
    'player_list_received',false,
    'entry_fee',0
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.ppl_admin_create_girls_team_pending_roster(text,text,text,text,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ppl_admin_create_girls_team_pending_roster(text,text,text,text,text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.ppl_admin_set_girls_player_list_received(
  p_team_id uuid,
  p_received boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sport text;
  v_status text;
  v_player_count integer;
BEGIN
  IF NOT public.ppl_is_admin() THEN
    RAISE EXCEPTION 'Administrator access required.';
  END IF;

  SELECT sport,status
    INTO v_sport,v_status
  FROM public.ppl_teams
  WHERE id=p_team_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team registration not found.';
  END IF;
  IF v_sport <> 'Volleyball-Girls' THEN
    RAISE EXCEPTION 'Separate player-list status is available only for Girls Volleyball.';
  END IF;
  IF v_status = 'Rejected' THEN
    RAISE EXCEPTION 'Rejected teams cannot have their player list marked as received.';
  END IF;

  SELECT count(*) INTO v_player_count
  FROM public.ppl_players
  WHERE team_id=p_team_id;

  IF p_received AND v_player_count < 5 THEN
    RAISE EXCEPTION 'At least five player records must be added (six team members including the captain) before marking the list as received.';
  END IF;

  UPDATE public.ppl_teams
  SET player_list_received=p_received
  WHERE id=p_team_id;

  INSERT INTO public.ppl_audit(admin_user,action,team_id,details)
  VALUES (
    auth.uid(),
    CASE WHEN p_received THEN 'girls_player_list_received' ELSE 'girls_player_list_reopened' END,
    p_team_id,
    jsonb_build_object(
      'player_list_received',p_received,
      'player_records',v_player_count
    )
  );

  RETURN jsonb_build_object(
    'team_id',p_team_id,
    'player_list_received',p_received,
    'player_records',v_player_count
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.ppl_admin_set_girls_player_list_received(uuid,boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ppl_admin_set_girls_player_list_received(uuid,boolean)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
