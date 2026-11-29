-- The public-content SELECT policies query ppl_admins to determine whether an
-- authenticated requester is an organiser. Grant the lookup permission while
-- keeping organiser rows protected by RLS.
GRANT SELECT ON TABLE public.ppl_admins TO anon, authenticated;

DROP POLICY IF EXISTS "admins can read own admin record" ON public.ppl_admins;
CREATE POLICY "admins can read own admin record"
ON public.ppl_admins
FOR SELECT
TO authenticated
USING ((SELECT auth.uid()) = user_id);
