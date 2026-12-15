-- Restore public directory access through the two restricted views.
-- Do not grant anon access to ppl_teams or ppl_players directly: those base
-- tables contain private identity/contact data.
-- The views expose confirmed teams only and a restricted set of public columns.

ALTER VIEW public.ppl_public_teams
  SET (security_barrier = true, security_invoker = false);

ALTER VIEW public.ppl_public_players
  SET (security_barrier = true, security_invoker = false);
