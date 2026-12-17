-- Optimise the Pargana review RLS policies and cover its foreign keys.
DROP POLICY IF EXISTS ppl_pargana_player_reviews_admin_select
  ON public.ppl_pargana_player_reviews;
DROP POLICY IF EXISTS ppl_pargana_player_reviews_admin_insert
  ON public.ppl_pargana_player_reviews;
DROP POLICY IF EXISTS ppl_pargana_player_reviews_admin_update
  ON public.ppl_pargana_player_reviews;

CREATE POLICY ppl_pargana_player_reviews_admin_select
  ON public.ppl_pargana_player_reviews FOR SELECT TO authenticated
  USING ((select public.ppl_is_admin()));

CREATE POLICY ppl_pargana_player_reviews_admin_insert
  ON public.ppl_pargana_player_reviews FOR INSERT TO authenticated
  WITH CHECK (
    (select public.ppl_is_admin())
    AND created_by = (select auth.uid())
  );

CREATE POLICY ppl_pargana_player_reviews_admin_update
  ON public.ppl_pargana_player_reviews FOR UPDATE TO authenticated
  USING ((select public.ppl_is_admin()))
  WITH CHECK (
    (select public.ppl_is_admin())
    AND updated_by = (select auth.uid())
  );

CREATE INDEX IF NOT EXISTS ppl_pargana_player_reviews_team_id_idx
  ON public.ppl_pargana_player_reviews(team_id);
CREATE INDEX IF NOT EXISTS ppl_pargana_player_reviews_player_id_idx
  ON public.ppl_pargana_player_reviews(player_id);
CREATE INDEX IF NOT EXISTS ppl_pargana_player_reviews_created_by_idx
  ON public.ppl_pargana_player_reviews(created_by);
CREATE INDEX IF NOT EXISTS ppl_pargana_player_reviews_updated_by_idx
  ON public.ppl_pargana_player_reviews(updated_by);
CREATE INDEX IF NOT EXISTS ppl_pargana_player_review_history_changed_by_idx
  ON public.ppl_pargana_player_review_history(changed_by);
