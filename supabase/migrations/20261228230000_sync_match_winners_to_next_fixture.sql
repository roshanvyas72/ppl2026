-- Automatically advance recorded match winners into the linked next fixture slot.
-- Applies to Cricket, Volleyball, Shooting Ball and Volleyball-Girls.
-- A corrected/cleared/deleted result is reflected in the destination slot too.

CREATE OR REPLACE FUNCTION public.ppl_sync_fixture_participant_from_result(
  p_sport text,
  p_source_match_key text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_target_match_key text;
  v_next_slot text;
  v_bye_winner text;
  v_result_winner text;
  v_participant text;
BEGIN
  IF nullif(btrim(p_sport), '') IS NULL
     OR nullif(btrim(p_source_match_key), '') IS NULL THEN
    RETURN;
  END IF;

  SELECT
    f.next_match_key,
    f.next_slot,
    CASE
      WHEN f.is_bye THEN coalesce(nullif(btrim(f.team_a), ''), nullif(btrim(f.team_b), ''))
      ELSE NULL
    END
  INTO v_target_match_key, v_next_slot, v_bye_winner
  FROM public.ppl_fixtures AS f
  WHERE f.sport = p_sport
    AND f.match_key = p_source_match_key;

  IF NOT FOUND
     OR nullif(btrim(v_target_match_key), '') IS NULL
     OR v_next_slot NOT IN ('A', 'B') THEN
    RETURN;
  END IF;

  SELECT nullif(btrim(r.winner_team), '')
  INTO v_result_winner
  FROM public.ppl_results AS r
  WHERE r.sport = p_sport
    AND r.match_key = p_source_match_key;

  v_participant := coalesce(
    v_result_winner,
    v_bye_winner,
    'Winner of ' || p_source_match_key
  );

  IF v_next_slot = 'A' THEN
    UPDATE public.ppl_fixtures
       SET team_a = v_participant
     WHERE sport = p_sport
       AND match_key = v_target_match_key
       AND team_a IS DISTINCT FROM v_participant;
  ELSE
    UPDATE public.ppl_fixtures
       SET team_b = v_participant
     WHERE sport = p_sport
       AND match_key = v_target_match_key
       AND team_b IS DISTINCT FROM v_participant;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ppl_sync_result_winner_to_next_fixture()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.ppl_sync_fixture_participant_from_result(OLD.sport, OLD.match_key);
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.sport IS DISTINCT FROM NEW.sport
       OR OLD.match_key IS DISTINCT FROM NEW.match_key THEN
      PERFORM public.ppl_sync_fixture_participant_from_result(OLD.sport, OLD.match_key);
    END IF;

    PERFORM public.ppl_sync_fixture_participant_from_result(NEW.sport, NEW.match_key);
    RETURN NEW;
  ELSE
    PERFORM public.ppl_sync_fixture_participant_from_result(NEW.sport, NEW.match_key);
    RETURN NEW;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.ppl_sync_fixture_participant_from_result(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ppl_sync_result_winner_to_next_fixture() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS ppl_results_sync_winner_to_next_fixture ON public.ppl_results;

CREATE TRIGGER ppl_results_sync_winner_to_next_fixture
AFTER INSERT OR UPDATE OR DELETE ON public.ppl_results
FOR EACH ROW
EXECUTE FUNCTION public.ppl_sync_result_winner_to_next_fixture();

COMMENT ON FUNCTION public.ppl_sync_fixture_participant_from_result(text, text)
IS 'Synchronizes the result winner into the linked next fixture slot, or restores the feeder placeholder when no winner is stored.';

COMMENT ON FUNCTION public.ppl_sync_result_winner_to_next_fixture()
IS 'Keeps next-round fixture participant slots in sync after any result insert, update, or delete.';
