-- PPL-2026: make public roster views obey invoker permissions and RLS.
-- PostgreSQL 17 supports security_invoker views.

ALTER VIEW public.ppl_public_teams SET (security_invoker = true);
ALTER VIEW public.ppl_public_players SET (security_invoker = true);

-- The views expose only these non-private columns. Do not grant access to
-- captain/player mobile numbers, edit-code hashes, verification metadata,
-- or other private registration fields.
REVOKE ALL ON TABLE public.ppl_teams, public.ppl_players FROM anon, authenticated;

GRANT SELECT (
  id, sport, team_name, village, captain_name, created_at,
  captain_father_name, status
) ON TABLE public.ppl_teams TO anon, authenticated;

GRANT SELECT (
  team_id, name, village, father_name
) ON TABLE public.ppl_players TO anon, authenticated;

DROP POLICY IF EXISTS "PPL public confirmed teams only" ON public.ppl_teams;
CREATE POLICY "PPL public confirmed teams only"
  ON public.ppl_teams
  FOR SELECT
  TO anon, authenticated
  USING (status = 'Confirmed');

DROP POLICY IF EXISTS "PPL public players from confirmed teams only" ON public.ppl_players;
CREATE POLICY "PPL public players from confirmed teams only"
  ON public.ppl_players
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.ppl_teams AS t
      WHERE t.id = ppl_players.team_id
        AND t.status = 'Confirmed'
    )
  );

-- Published-content policies: evaluate the current user once per statement.
DROP POLICY IF EXISTS "published announcements read" ON public.ppl_announcements;
CREATE POLICY "published announcements read"
  ON public.ppl_announcements
  FOR SELECT
  TO anon, authenticated
  USING (
    published
    OR EXISTS (
      SELECT 1
      FROM public.ppl_admins AS a
      WHERE a.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "published fixtures read" ON public.ppl_fixtures;
CREATE POLICY "published fixtures read"
  ON public.ppl_fixtures
  FOR SELECT
  TO anon, authenticated
  USING (
    published
    OR EXISTS (
      SELECT 1
      FROM public.ppl_admins AS a
      WHERE a.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "published results read" ON public.ppl_results;
CREATE POLICY "published results read"
  ON public.ppl_results
  FOR SELECT
  TO anon, authenticated
  USING (
    published
    OR EXISTS (
      SELECT 1
      FROM public.ppl_admins AS a
      WHERE a.user_id = (SELECT auth.uid())
    )
  );

-- Privileged organiser RPCs must not be callable by anonymous visitors.
-- Their SECURITY DEFINER bodies retain explicit ppl_is_admin() checks.
REVOKE EXECUTE ON FUNCTION public.ppl_admin_duplicate_flags(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ppl_admin_duplicate_flags(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.ppl_admin_registrations(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ppl_admin_registrations(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.ppl_admin_resolve_duplicate(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ppl_admin_resolve_duplicate(uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.ppl_admin_set_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ppl_admin_set_status(uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.ppl_is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ppl_is_admin() TO authenticated;

-- This SECURITY DEFINER routine is a trigger function, not a public RPC.
REVOKE EXECUTE ON FUNCTION public.ppl_enforce_team_confirmation_verification()
  FROM PUBLIC, anon, authenticated;

-- New functions created by postgres must be explicitly granted to API roles.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

-- Index the unindexed foreign-key columns reported by the live advisor.
CREATE INDEX IF NOT EXISTS ppl_audit_admin_user_idx
  ON public.ppl_audit (admin_user);
CREATE INDEX IF NOT EXISTS ppl_audit_team_id_idx
  ON public.ppl_audit (team_id);
CREATE INDEX IF NOT EXISTS ppl_duplicate_flags_matched_player_id_idx
  ON public.ppl_duplicate_flags (matched_player_id);
CREATE INDEX IF NOT EXISTS ppl_duplicate_flags_registration_team_id_idx
  ON public.ppl_duplicate_flags (registration_team_id);
CREATE INDEX IF NOT EXISTS ppl_duplicate_flags_reviewed_by_idx
  ON public.ppl_duplicate_flags (reviewed_by);
CREATE INDEX IF NOT EXISTS ppl_duplicate_flags_submitted_player_id_idx
  ON public.ppl_duplicate_flags (submitted_player_id);
CREATE INDEX IF NOT EXISTS ppl_players_team_id_idx
  ON public.ppl_players (team_id);
CREATE INDEX IF NOT EXISTS ppl_teams_captain_user_idx
  ON public.ppl_teams (captain_user);
CREATE INDEX IF NOT EXISTS ppl_teams_captain_verified_by_idx
  ON public.ppl_teams (captain_verified_by);
CREATE INDEX IF NOT EXISTS ppl_teams_payment_verified_by_idx
  ON public.ppl_teams (payment_verified_by);
