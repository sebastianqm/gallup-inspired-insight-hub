CREATE OR REPLACE FUNCTION public.can_use_resource(p_resource text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL
 AND coalesce((SELECT enabled FROM public.user_admin_state WHERE user_id=auth.uid()),true)
 AND CASE
 WHEN p_resource IN ('module:admin','module:journey') THEN public.has_role(auth.uid(),'developer')
 WHEN public.has_role(auth.uid(),'developer') THEN p_resource IN ('module:tests','module:audit') AND coalesce((SELECT allowed FROM public.user_access WHERE user_id=auth.uid() AND resource=p_resource),true)
 ELSE public.has_role(auth.uid(),'manager') AND coalesce((SELECT allowed FROM public.user_access WHERE user_id=auth.uid() AND resource=p_resource),p_resource <> 'module:audit') END;
$$;
REVOKE ALL ON FUNCTION public.can_use_resource(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_use_resource(text) TO authenticated, service_role;
DROP POLICY "demo read" ON public.traces;
REVOKE SELECT ON public.traces FROM anon;
CREATE POLICY "Authorized trace access" ON public.traces FOR SELECT TO authenticated USING (public.can_use_resource('module:audit'));
DROP POLICY "demo read" ON public.chat_messages;
REVOKE SELECT ON public.chat_messages FROM anon,authenticated;
DROP POLICY "demo read" ON public.plans;
REVOKE SELECT ON public.plans FROM anon;
CREATE POLICY "Team plan access" ON public.plans FOR SELECT TO authenticated USING (team_id=(SELECT team_id FROM public.profiles WHERE id=auth.uid()) AND (public.can_use_resource('module:home') OR public.can_use_resource('module:builder') OR public.can_use_resource('module:followup')));
DROP POLICY "demo read" ON public.plan_blocks;
REVOKE SELECT ON public.plan_blocks FROM anon;
CREATE POLICY "Team plan step access" ON public.plan_blocks FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.plans p WHERE p.plan_id=plan_blocks.plan_id));
DROP POLICY "demo read" ON public.events;
REVOKE SELECT ON public.events FROM anon;
CREATE POLICY "Team plan event access" ON public.events FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.plans p WHERE p.plan_id=events.plan_id));
DROP POLICY "demo read" ON public.outcomes;
REVOKE SELECT ON public.outcomes FROM anon;
CREATE POLICY "Team outcome access" ON public.outcomes FOR SELECT TO authenticated USING (team_id=(SELECT team_id FROM public.profiles WHERE id=auth.uid()) AND (public.can_use_resource('module:home') OR public.can_use_resource('module:followup')));
DROP POLICY "demo read" ON public.signals;
REVOKE SELECT ON public.signals FROM anon;
CREATE POLICY "Team signal access" ON public.signals FOR SELECT TO authenticated USING (team_id=(SELECT team_id FROM public.profiles WHERE id=auth.uid()) AND (public.can_use_resource('module:home') OR public.can_use_resource('module:insights') OR public.can_use_resource('module:builder')));