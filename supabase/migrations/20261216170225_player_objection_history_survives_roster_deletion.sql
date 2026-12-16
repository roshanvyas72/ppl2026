-- Keep snapshot objections available if a current player roster row is deleted.
ALTER TABLE public.ppl_player_objections
  DROP CONSTRAINT IF EXISTS ppl_player_objections_check;
