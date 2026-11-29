CREATE OR REPLACE FUNCTION public.ppl_advance_match_result()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sport text;
  v_match_key text;
  v_winner text;
  v_fixture public.ppl_fixtures%ROWTYPE;
  v_advance_key text;
  v_advance_slot text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_sport := OLD.sport;
    v_match_key := OLD.match_key;
    v_winner := NULL;
  ELSE
    v_sport := NEW.sport;
    v_match_key := NEW.match_key;
    v_winner := NEW.winner_team;
  END IF;
  IF v_match_key IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  SELECT * INTO v_fixture
    FROM public.ppl_fixtures
   WHERE sport = v_sport AND match_key = v_match_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture match key % was not found for %.',v_match_key,v_sport;
  END IF;

  IF v_winner IS NOT NULL
     AND v_winner IS DISTINCT FROM v_fixture.team_a
     AND v_winner IS DISTINCT FROM v_fixture.team_b THEN
    RAISE EXCEPTION 'Winner must match Team A or Team B for match %.',v_match_key;
  END IF;
  v_advance_key := v_fixture.next_match_key;
  v_advance_slot := v_fixture.next_slot;
  IF v_advance_key IS NOT NULL AND v_advance_slot IS NOT NULL THEN
    IF v_advance_slot = 'A' THEN
      UPDATE public.ppl_fixtures SET team_a = v_winner
       WHERE sport = v_sport AND match_key = v_advance_key;
    ELSE
      UPDATE public.ppl_fixtures SET team_b = v_winner
       WHERE sport = v_sport AND match_key = v_advance_key;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$function$;