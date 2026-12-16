-- Restore the general public registration cutoff for every sport, including Volleyball-Girls.
-- Admin/organiser access remains available.

DO $migration$
DECLARE
  v_definition text;
  v_submit_open text := $girls$
if now() >= timestamptz '2026-12-16 00:00:00+05:30'
     and not public.ppl_is_admin()
     and coalesce(p_sport,'') <> 'Volleyball-Girls' then
    raise exception 'Cricket, Volleyball and Shooting Ball registration is closed. Volleyball-Girls registration remains open.';
  end if;
$girls$;
  v_submit_closed text := $closed$
if now() >= timestamptz '2026-12-16 00:00:00+05:30' and not public.ppl_is_admin() then
    raise exception 'Team registration and captain edits closed after 15 December 2026 at 11:59 PM IST.';
  end if;
$closed$;
  v_edit_open text := $editgirls$
if now() >= timestamptz '2026-12-16 00:00:00+05:30'
     and not public.ppl_is_admin()
     and v_team.sport <> 'Volleyball-Girls' then
    raise exception 'Captain edits are closed for this sport. Volleyball-Girls captain edits remain open.';
  end if;
$editgirls$;
  v_edit_closed text := $closed$if now() >= timestamptz '2026-12-16 00:00:00+05:30' and not public.ppl_is_admin() then
    raise exception 'Team registration and captain edits closed after 15 December 2026 at 11:59 PM IST.';
  end if;$closed$;
BEGIN
  v_definition := pg_get_functiondef('public.ppl_submit_team(text,text,text,text,text,text,jsonb)'::regprocedure);
  IF position(v_submit_open in v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not find the Girls Volleyball exception in ppl_submit_team.';
  END IF;
  v_definition := replace(v_definition,v_submit_open,v_submit_closed);
  EXECUTE v_definition;

  v_definition := pg_get_functiondef('public.ppl_captain_edit_load(text,text)'::regprocedure);
  IF position(v_edit_open in v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not find the Girls Volleyball exception in ppl_captain_edit_load.';
  END IF;
  v_definition := replace(v_definition,v_edit_open,v_edit_closed);
  EXECUTE v_definition;

  v_definition := pg_get_functiondef('public.ppl_captain_edit_team(text,text,jsonb,jsonb)'::regprocedure);
  IF position(v_edit_open in v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not find the Girls Volleyball exception in ppl_captain_edit_team.';
  END IF;
  v_definition := replace(v_definition,v_edit_open,v_edit_closed);
  EXECUTE v_definition;
END
$migration$;
