CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id) $$;
REVOKE ALL ON FUNCTION public.has_any_role(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_any_role(uuid) TO authenticated;

DROP POLICY IF EXISTS "teams read signed in" ON public.teams;
CREATE POLICY "teams read by role" ON public.teams FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'hr') OR public.has_role(auth.uid(),'developer')
  OR team_id = (SELECT p.team_id FROM public.profiles p WHERE p.id = auth.uid()));

DROP POLICY IF EXISTS finance_assumptions_select ON public.finance_assumptions;
CREATE POLICY finance_assumptions_select ON public.finance_assumptions FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'hr') OR public.has_role(auth.uid(),'developer'));

DROP POLICY IF EXISTS "demo read" ON public.sources;
DROP POLICY IF EXISTS "demo read" ON public.q12_items;
DROP POLICY IF EXISTS "demo read" ON public.block_edges;
DROP POLICY IF EXISTS "demo read" ON public.blocks;
DROP POLICY IF EXISTS "demo read" ON public.survey_waves;
REVOKE SELECT ON public.sources, public.q12_items, public.block_edges, public.blocks, public.survey_waves FROM anon;
CREATE POLICY "read by app members" ON public.sources FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));
CREATE POLICY "read by app members" ON public.q12_items FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));
CREATE POLICY "read by app members" ON public.block_edges FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));
CREATE POLICY "read by app members" ON public.blocks FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));
CREATE POLICY "read by app members" ON public.survey_waves FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));