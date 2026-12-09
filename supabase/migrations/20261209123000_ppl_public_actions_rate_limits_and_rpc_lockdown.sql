-- PPL-2026: move public registration/captain-edit RPC access behind a rate-limited Edge Function.
CREATE TABLE IF NOT EXISTS public.ppl_public_rate_limits (
  ip_hash text NOT NULL CHECK (ip_hash ~ '^[0-9a-f]{64}$'),
  action text NOT NULL CHECK (action IN ('register_team','captain_edit_load','captain_edit_save')),
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 1 CHECK (request_count >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ip_hash, action, window_start)
);

ALTER TABLE public.ppl_public_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ppl_public_rate_limits FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ppl_consume_public_rate_limit(
  p_ip_hash text,
  p_action text,
  p_window_seconds integer,
  p_max_requests integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_window_start timestamptz;
  v_request_count integer;
BEGIN
  IF p_ip_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid rate-limit fingerprint.';
  END IF;

  IF p_action NOT IN ('register_team','captain_edit_load','captain_edit_save') THEN
    RAISE EXCEPTION 'Invalid public action.';
  END IF;

  IF p_window_seconds NOT BETWEEN 60 AND 3600
     OR p_max_requests NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid rate-limit configuration.';
  END IF;

  v_window_start := pg_catalog.to_timestamp(
    floor(extract(epoch FROM pg_catalog.clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  INSERT INTO public.ppl_public_rate_limits (
    ip_hash, action, window_start, request_count, created_at
  )
  VALUES (p_ip_hash, p_action, v_window_start, 1, pg_catalog.now())
  ON CONFLICT (ip_hash, action, window_start)
  DO UPDATE SET request_count = public.ppl_public_rate_limits.request_count + 1
  RETURNING request_count INTO v_request_count;

  -- Keep the private limiter table bounded without retaining raw IP addresses.
  DELETE FROM public.ppl_public_rate_limits
  WHERE created_at < pg_catalog.now() - interval '48 hours';

  RETURN v_request_count <= p_max_requests;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.ppl_consume_public_rate_limit(text, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ppl_consume_public_rate_limit(text, text, integer, integer)
  TO service_role;

-- Public visitors now call ppl-public-actions; only the Edge Function's service
-- credential can call these SECURITY DEFINER RPCs directly.
REVOKE EXECUTE ON FUNCTION public.ppl_submit_team(text, text, text, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ppl_submit_team(text, text, text, text, text, text, jsonb)
  TO service_role;

REVOKE EXECUTE ON FUNCTION public.ppl_captain_edit_load(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ppl_captain_edit_load(text, text)
  TO service_role;

REVOKE EXECUTE ON FUNCTION public.ppl_captain_edit_team(text, text, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ppl_captain_edit_team(text, text, jsonb, jsonb)
  TO service_role;
