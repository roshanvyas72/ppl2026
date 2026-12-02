-- Ensure SECURITY DEFINER team-edit routines can resolve pgcrypto.digest().
-- pgcrypto is installed in the Supabase "extensions" schema.
alter function public.ppl_admin_sheet_apply(jsonb, jsonb, jsonb, jsonb, jsonb)
  set search_path = public, extensions;

alter function public.ppl_captain_edit_load(text, text)
  set search_path = public, extensions;
