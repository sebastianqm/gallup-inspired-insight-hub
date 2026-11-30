DROP POLICY IF EXISTS "demo read" ON public.teams;
REVOKE SELECT ON public.teams FROM anon;
CREATE POLICY "teams read signed in" ON public.teams FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

CREATE OR REPLACE FUNCTION public.signup_team_options()
RETURNS TABLE(team_id text, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT t.team_id, t.name FROM public.teams t ORDER BY t.team_id $$;
REVOKE ALL ON FUNCTION public.signup_team_options() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.signup_team_options() TO anon, authenticated;