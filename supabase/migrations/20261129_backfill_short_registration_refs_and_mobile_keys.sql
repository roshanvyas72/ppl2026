DO $migration$
DECLARE
  v_team record;
  v_reference text;
BEGIN
  FOR v_team IN
    SELECT id FROM public.ppl_teams WHERE registration_ref IS NULL
  LOOP
    v_reference := public.ppl_generate_registration_ref();
    UPDATE public.ppl_teams SET registration_ref=v_reference WHERE id=v_team.id;
  END LOOP;
END;
$migration$;

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.ppl_teams t
    WHERE right(regexp_replace(coalesce(t.captain_phone,''),'\D','','g'),10) !~ '^[6-9][0-9]{9}$'
  ) THEN
    RAISE EXCEPTION 'A team has an invalid captain mobile number. Fix it before switching security keys.';
  END IF;
END;
$migration$;

UPDATE public.ppl_teams t
SET captain_edit_token_hash=encode(
  digest(right(regexp_replace(t.captain_phone,'\D','','g'),10),'sha256'),
  'hex'
);
