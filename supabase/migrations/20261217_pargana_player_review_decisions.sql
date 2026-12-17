-- Organiser decisions for Pargana / village verification candidates.
-- "No Objection" is kept separate from formal objection allegations.
CREATE TABLE IF NOT EXISTS public.ppl_pargana_player_reviews (
  record_key text PRIMARY KEY,
  record_type text NOT NULL CHECK (record_type IN ('player','captain')),
  team_id uuid REFERENCES public.ppl_teams(id) ON DELETE SET NULL,
  player_id uuid REFERENCES public.ppl_players(id) ON DELETE SET NULL,
  sport text NOT NULL CHECK (sport IN ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls')),
  team_name text NOT NULL,
  team_village text,
  player_name text NOT NULL,
  father_name text,
  player_village text,
  player_mobile text,
  case_type text NOT NULL CHECK (case_type IN ('pargana_mismatch','village_mapping_unverified','manual_objection')),
  decision text NOT NULL CHECK (decision IN ('no_objection','add_to_objection')),
  review_note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ppl_pargana_player_reviews_decision_sport_idx
  ON public.ppl_pargana_player_reviews(decision,sport);
CREATE INDEX IF NOT EXISTS ppl_pargana_player_reviews_updated_idx
  ON public.ppl_pargana_player_reviews(updated_at DESC);

ALTER TABLE public.ppl_pargana_player_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ppl_pargana_player_reviews FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.ppl_pargana_player_reviews TO authenticated;

DROP POLICY IF EXISTS ppl_pargana_player_reviews_admin_select
  ON public.ppl_pargana_player_reviews;
DROP POLICY IF EXISTS ppl_pargana_player_reviews_admin_insert
  ON public.ppl_pargana_player_reviews;
DROP POLICY IF EXISTS ppl_pargana_player_reviews_admin_update
  ON public.ppl_pargana_player_reviews;

CREATE POLICY ppl_pargana_player_reviews_admin_select
  ON public.ppl_pargana_player_reviews FOR SELECT TO authenticated
  USING (public.ppl_is_admin());
CREATE POLICY ppl_pargana_player_reviews_admin_insert
  ON public.ppl_pargana_player_reviews FOR INSERT TO authenticated
  WITH CHECK (public.ppl_is_admin() AND created_by = auth.uid());
CREATE POLICY ppl_pargana_player_reviews_admin_update
  ON public.ppl_pargana_player_reviews FOR UPDATE TO authenticated
  USING (public.ppl_is_admin())
  WITH CHECK (public.ppl_is_admin() AND updated_by = auth.uid());

-- Append-only history for organiser review decisions.
CREATE TABLE IF NOT EXISTS public.ppl_pargana_player_review_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  record_key text NOT NULL,
  action text NOT NULL CHECK (action IN ('INSERT','UPDATE','DELETE')),
  before_row jsonb,
  after_row jsonb,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ppl_pargana_player_review_history_key_idx
  ON public.ppl_pargana_player_review_history(record_key,changed_at DESC);

ALTER TABLE public.ppl_pargana_player_review_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ppl_pargana_player_review_history FROM PUBLIC, anon;
GRANT SELECT ON public.ppl_pargana_player_review_history TO authenticated;
DROP POLICY IF EXISTS ppl_pargana_player_review_history_admin_select
  ON public.ppl_pargana_player_review_history;
CREATE POLICY ppl_pargana_player_review_history_admin_select
  ON public.ppl_pargana_player_review_history FOR SELECT TO authenticated
  USING (public.ppl_is_admin());

CREATE OR REPLACE FUNCTION public.ppl_record_pargana_player_review_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.ppl_pargana_player_review_history
      (record_key,action,before_row,after_row,changed_by)
    VALUES (NEW.record_key,'INSERT',NULL,to_jsonb(NEW),auth.uid());
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.ppl_pargana_player_review_history
      (record_key,action,before_row,after_row,changed_by)
    VALUES (NEW.record_key,'UPDATE',to_jsonb(OLD),to_jsonb(NEW),auth.uid());
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.ppl_pargana_player_review_history
      (record_key,action,before_row,after_row,changed_by)
    VALUES (OLD.record_key,'DELETE',to_jsonb(OLD),NULL,auth.uid());
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.ppl_record_pargana_player_review_history()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_ppl_pargana_player_review_history
  ON public.ppl_pargana_player_reviews;
CREATE TRIGGER trg_ppl_pargana_player_review_history
AFTER INSERT OR UPDATE OR DELETE ON public.ppl_pargana_player_reviews
FOR EACH ROW EXECUTE FUNCTION public.ppl_record_pargana_player_review_history();
