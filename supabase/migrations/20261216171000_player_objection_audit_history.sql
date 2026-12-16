-- Append-only audit history for PPL player objections and committee decisions.
CREATE TABLE IF NOT EXISTS public.ppl_player_objection_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  objection_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('INSERT','UPDATE','DELETE')),
  before_row jsonb,
  after_row jsonb,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ppl_player_objection_history_objection_idx
  ON public.ppl_player_objection_history(objection_id, changed_at DESC);

ALTER TABLE public.ppl_player_objection_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ppl_player_objection_history FROM PUBLIC, anon;
GRANT SELECT ON public.ppl_player_objection_history TO authenticated;
DROP POLICY IF EXISTS ppl_player_objection_history_admin_select
  ON public.ppl_player_objection_history;
CREATE POLICY ppl_player_objection_history_admin_select
  ON public.ppl_player_objection_history
  FOR SELECT TO authenticated
  USING (public.ppl_is_admin());

CREATE OR REPLACE FUNCTION public.ppl_record_player_objection_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.ppl_player_objection_history
      (objection_id, action, before_row, after_row, changed_by)
    VALUES
      (NEW.id, 'INSERT', NULL, to_jsonb(NEW), auth.uid());
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.ppl_player_objection_history
      (objection_id, action, before_row, after_row, changed_by)
    VALUES
      (NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.ppl_player_objection_history
      (objection_id, action, before_row, after_row, changed_by)
    VALUES
      (OLD.id, 'DELETE', to_jsonb(OLD), NULL, auth.uid());
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.ppl_record_player_objection_history()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ppl_player_objection_history
  ON public.ppl_player_objections;
CREATE TRIGGER trg_ppl_player_objection_history
AFTER INSERT OR UPDATE OR DELETE ON public.ppl_player_objections
FOR EACH ROW
EXECUTE FUNCTION public.ppl_record_player_objection_history();
