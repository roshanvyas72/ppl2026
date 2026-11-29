ALTER TABLE public.ppl_teams
  ADD COLUMN IF NOT EXISTS registration_ref text;

CREATE OR REPLACE FUNCTION public.ppl_generate_registration_ref()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path TO 'public','extensions'
AS $function$
DECLARE
  v_reference text;
BEGIN
  LOOP
    v_reference := upper(encode(gen_random_bytes(4),'hex'));
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.ppl_teams t WHERE t.registration_ref=v_reference
    );
  END LOOP;
  RETURN v_reference;
END;
$function$;

ALTER TABLE public.ppl_teams
  ALTER COLUMN registration_ref SET DEFAULT public.ppl_generate_registration_ref();

REVOKE ALL ON FUNCTION public.ppl_generate_registration_ref() FROM PUBLIC, anon, authenticated;
