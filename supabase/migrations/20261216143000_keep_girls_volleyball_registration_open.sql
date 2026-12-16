-- Keep Volleyball-Girls registration and captain edits open after the general entry cutoff.
-- Cricket, Volleyball and Shooting Ball remain closed to public registration/editing.

DO $migration$
DECLARE
  v_definition text;
  v_old_cutoff text := $old$
if now() >= timestamptz '2026-12-16 00:00:00+05:30' and not public.ppl_is_admin() then
    raise exception 'Team registration and captain edits closed after 15 December 2026 at 11:59 PM IST.';
  end if;
$old$;
  v_new_submit_cutoff text := $new$
if now() >= timestamptz '2026-12-16 00:00:00+05:30'
     and not public.ppl_is_admin()
     and coalesce(p_sport,'') <> 'Volleyball-Girls' then
    raise exception 'Cricket, Volleyball and Shooting Ball registration is closed. Volleyball-Girls registration remains open.';
  end if;
$new$;
  v_lookup_anchor text := $anchor$
if not found then raise exception 'Registration reference or captain mobile security key is incorrect.'; end if;
$anchor$;
  v_sport_check text := $check$
if now() >= timestamptz '2026-12-16 00:00:00+05:30'
     and not public.ppl_is_admin()
     and v_team.sport <> 'Volleyball-Girls' then
    raise exception 'Captain edits are closed for this sport. Volleyball-Girls captain edits remain open.';
  end if;
$check$;
  v_signature text;
BEGIN
  -- New public registration: only Volleyball-Girls is exempt.
  v_definition := pg_get_functiondef(
    'public.ppl_submit_team(text,text,text,text,text,text,jsonb)'::regprocedure
  );
  IF position(v_old_cutoff in v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not locate the original registration cutoff in ppl_submit_team.';
  END IF;
  v_definition := replace(v_definition,v_old_cutoff,v_new_submit_cutoff);
  EXECUTE v_definition;

  -- Captain edit lookup must identify the team before applying the sport-specific cutoff.
  v_signature := 'public.ppl_captain_edit_load(text,text)';
  v_definition := pg_get_functiondef(v_signature::regprocedure);
  IF position(v_old_cutoff in v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not locate the original cutoff in ppl_captain_edit_load.';
  END IF;
  v_definition := replace(v_definition,v_old_cutoff,'');
  IF position(v_lookup_anchor in v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not locate the team lookup result in ppl_captain_edit_load.';
  END IF;
  v_definition := replace(v_definition,v_lookup_anchor,v_lookup_anchor || v_sport_check);
  EXECUTE v_definition;

  -- Captain edit save independently enforces the cutoff against the verified stored team sport.
  v_signature := 'public.ppl_captain_edit_team(text,text,jsonb,jsonb)';
  v_definition := pg_get_functiondef(v_signature::regprocedure);
  IF position(v_old_cutoff in v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not locate the original cutoff in ppl_captain_edit_team.';
  END IF;
  v_definition := replace(v_definition,v_old_cutoff,'');
  IF position(v_lookup_anchor in v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not locate the team lookup result in ppl_captain_edit_team.';
  END IF;
  v_definition := replace(v_definition,v_lookup_anchor,v_lookup_anchor || v_sport_check);
  EXECUTE v_definition;
END
$migration$;
