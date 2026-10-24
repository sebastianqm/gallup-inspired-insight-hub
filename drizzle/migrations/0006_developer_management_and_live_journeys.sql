CREATE TABLE public.user_admin_state (
 user_id uuid PRIMARY KEY, enabled boolean NOT NULL DEFAULT true, last_seen_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
GRANT SELECT ON public.user_admin_state TO authenticated;
GRANT ALL ON public.user_admin_state TO service_role;
ALTER TABLE public.user_admin_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own state or developer" ON public.user_admin_state FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'developer'));
CREATE TABLE public.user_access (
 user_id uuid NOT NULL, resource text NOT NULL, allowed boolean NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id, resource)
);
GRANT SELECT ON public.user_access TO authenticated;
GRANT ALL ON public.user_access TO service_role;
ALTER TABLE public.user_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own access or developer" ON public.user_access FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'developer'));
CREATE TABLE public.admin_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, target_id uuid, target_label text NOT NULL, action text NOT NULL, changes jsonb NOT NULL DEFAULT '{}'::jsonb, status text NOT NULL DEFAULT 'completed', created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz
);
GRANT SELECT ON public.admin_audit TO authenticated;
GRANT ALL ON public.admin_audit TO service_role;
ALTER TABLE public.admin_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Developer audit" ON public.admin_audit FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'developer'));
CREATE TABLE public.journey_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, session_id text NOT NULL, kind text NOT NULL, module text NOT NULL, agent text, trace_id text, status text NOT NULL DEFAULT 'completed', metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.journey_events TO authenticated;
GRANT ALL ON public.journey_events TO service_role;
ALTER TABLE public.journey_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Developer journeys" ON public.journey_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'developer'));
CREATE INDEX journey_user_time ON public.journey_events(user_id, created_at DESC);
CREATE TABLE public.agent_usage (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, session_id text NOT NULL, trace_id text, agent text NOT NULL, provider text NOT NULL, model text, status text NOT NULL DEFAULT 'running', input_tokens integer, output_tokens integer, cached_tokens integer, cost numeric, currency text, cost_kind text NOT NULL DEFAULT 'unknown', run_id text, latency_ms integer, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz
);
GRANT SELECT ON public.agent_usage TO authenticated;
GRANT ALL ON public.agent_usage TO service_role;
ALTER TABLE public.agent_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Developer usage" ON public.agent_usage FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'developer'));
CREATE INDEX usage_user_time ON public.agent_usage(user_id, created_at DESC);
ALTER PUBLICATION supabase_realtime ADD TABLE public.journey_events;
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_usage;
ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_audit;
CREATE OR REPLACE FUNCTION public.guard_managed_profile_team() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF NEW.team_id IS DISTINCT FROM OLD.team_id AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
  RAISE EXCEPTION 'Team assignment can only be changed by user administration';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_profile_team BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_managed_profile_team();
CREATE OR REPLACE FUNCTION public.admin_update_user_settings(p_actor uuid, p_target uuid, p_label text, p_name text, p_team text, p_role public.app_role, p_enabled boolean, p_access jsonb) RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE old_profile jsonb; old_roles jsonb; old_access jsonb; old_enabled boolean; new_profile jsonb; changed jsonb := '{}'::jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(71234001);
 IF NOT public.has_role(p_actor, 'developer') THEN RAISE EXCEPTION 'Developer access required'; END IF;
 IF p_actor = p_target AND (p_role <> 'developer' OR NOT p_enabled) THEN RAISE EXCEPTION 'You cannot remove your own developer access'; END IF;
 IF public.has_role(p_target, 'developer') AND (p_role <> 'developer' OR NOT p_enabled) AND (SELECT count(*) FROM public.user_roles r LEFT JOIN public.user_admin_state s ON s.user_id=r.user_id WHERE r.role='developer' AND coalesce(s.enabled,true)) <= 1 THEN RAISE EXCEPTION 'At least one active developer must remain'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.teams WHERE team_id=p_team) THEN RAISE EXCEPTION 'Team not found'; END IF;
 SELECT to_jsonb(p) INTO old_profile FROM public.profiles p WHERE id=p_target;
 IF old_profile IS NULL THEN RAISE EXCEPTION 'User profile not found'; END IF;
 SELECT coalesce(jsonb_agg(role),'[]'::jsonb) INTO old_roles FROM public.user_roles WHERE user_id=p_target;
 SELECT coalesce(jsonb_object_agg(resource,allowed),'{}'::jsonb) INTO old_access FROM public.user_access WHERE user_id=p_target;
 SELECT coalesce((SELECT enabled FROM public.user_admin_state WHERE user_id=p_target),true) INTO old_enabled;
 UPDATE public.profiles SET full_name=p_name,team_id=p_team WHERE id=p_target;
 DELETE FROM public.user_roles WHERE user_id=p_target;
 INSERT INTO public.user_roles(user_id,role) VALUES(p_target,p_role);
 INSERT INTO public.user_admin_state(user_id,enabled,updated_at) VALUES(p_target,p_enabled,now()) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,updated_at=now();
 DELETE FROM public.user_access WHERE user_id=p_target;
 INSERT INTO public.user_access(user_id,resource,allowed) SELECT p_target,key,value::boolean FROM jsonb_each_text(p_access);
 IF old_profile->>'full_name' IS DISTINCT FROM p_name THEN changed := changed || jsonb_build_object('full_name',jsonb_build_object('before',old_profile->>'full_name','after',p_name)); END IF;
 IF old_profile->>'team_id' IS DISTINCT FROM p_team THEN changed := changed || jsonb_build_object('team_id',jsonb_build_object('before',old_profile->>'team_id','after',p_team)); END IF;
 IF old_roles IS DISTINCT FROM jsonb_build_array(p_role) THEN changed := changed || jsonb_build_object('role',jsonb_build_object('before',old_roles,'after',p_role)); END IF;
 IF old_enabled IS DISTINCT FROM p_enabled THEN changed := changed || jsonb_build_object('enabled',jsonb_build_object('before',old_enabled,'after',p_enabled)); END IF;
 IF old_access IS DISTINCT FROM p_access THEN changed := changed || jsonb_build_object('access',jsonb_build_object('before',old_access,'after',p_access)); END IF;
 IF changed <> '{}'::jsonb THEN INSERT INTO public.admin_audit(actor_id,target_id,target_label,action,changes) VALUES(p_actor,p_target,p_label,'user_updated',changed); END IF;
END; $$;
REVOKE ALL ON FUNCTION public.admin_update_user_settings(uuid,uuid,text,text,text,public.app_role,boolean,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_user_settings(uuid,uuid,text,text,text,public.app_role,boolean,jsonb) TO service_role;