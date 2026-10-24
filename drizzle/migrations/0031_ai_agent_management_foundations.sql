CREATE TABLE public.ai_agents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), identifier text NOT NULL UNIQUE, name text NOT NULL, description text NOT NULL DEFAULT '', responsibilities text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused','archived')), environment text NOT NULL DEFAULT 'testing' CHECK(environment IN ('development','testing','production')), builtin_key text, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), retention_days integer NOT NULL DEFAULT 90 CHECK(retention_days BETWEEN 1 AND 3650)
);
GRANT SELECT ON public.ai_agents TO authenticated;
GRANT ALL ON public.ai_agents TO service_role;
REVOKE ALL ON public.ai_agents FROM anon;
ALTER TABLE public.ai_agents ENABLE ROW LEVEL SECURITY;
CREATE POLICY developer_registry ON public.ai_agents FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'developer'));
CREATE TABLE public.ai_agent_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), agent_id uuid NOT NULL REFERENCES public.ai_agents(id), kind text NOT NULL CHECK(kind IN ('configuration','prompt')), version integer NOT NULL, content jsonb NOT NULL, checksum text NOT NULL, notes text NOT NULL DEFAULT '', author_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(agent_id,kind,version)
);
GRANT SELECT ON public.ai_agent_versions TO authenticated;
GRANT ALL ON public.ai_agent_versions TO service_role;
REVOKE ALL ON public.ai_agent_versions FROM anon;
ALTER TABLE public.ai_agent_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY developer_versions ON public.ai_agent_versions FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'developer'));
CREATE TABLE public.ai_agent_conversations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), agent_id uuid NOT NULL REFERENCES public.ai_agents(id), owner_id uuid NOT NULL, team_id text REFERENCES public.teams(team_id), title text NOT NULL DEFAULT 'Test conversation', created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ai_agent_conversations TO authenticated;
GRANT ALL ON public.ai_agent_conversations TO service_role;
REVOKE ALL ON public.ai_agent_conversations FROM anon;
ALTER TABLE public.ai_agent_conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY developer_own_conversations ON public.ai_agent_conversations FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'developer') AND owner_id=auth.uid());
CREATE TABLE public.ai_agent_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, agent_id uuid NOT NULL REFERENCES public.ai_agents(id), conversation_id uuid REFERENCES public.ai_agent_conversations(id), owner_id uuid NOT NULL, kind text NOT NULL, execution_id uuid, version_id uuid REFERENCES public.ai_agent_versions(id), payload jsonb NOT NULL DEFAULT '{}', idempotency_key text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ai_agent_events TO authenticated;
GRANT ALL ON public.ai_agent_events TO service_role;
REVOKE ALL ON public.ai_agent_events FROM anon;
ALTER TABLE public.ai_agent_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY developer_own_events ON public.ai_agent_events FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'developer') AND owner_id=auth.uid());
CREATE INDEX ai_agent_events_scope ON public.ai_agent_events(agent_id,owner_id,id);
CREATE TABLE public.ai_agent_memory (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), agent_id uuid NOT NULL REFERENCES public.ai_agents(id), owner_id uuid NOT NULL, conversation_id uuid REFERENCES public.ai_agent_conversations(id), source_event_id bigint NOT NULL REFERENCES public.ai_agent_events(id), kind text NOT NULL DEFAULT 'summary', content text NOT NULL, confidence text NOT NULL DEFAULT 'unverified', created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ai_agent_memory TO authenticated;
GRANT ALL ON public.ai_agent_memory TO service_role;
REVOKE ALL ON public.ai_agent_memory FROM anon;
ALTER TABLE public.ai_agent_memory ENABLE ROW LEVEL SECURITY;
CREATE POLICY developer_own_memory ON public.ai_agent_memory FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'developer') AND owner_id=auth.uid());
CREATE INDEX ai_agent_memory_search ON public.ai_agent_memory USING gin(to_tsvector('english',content));
CREATE TABLE public.ai_agent_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, agent_id uuid REFERENCES public.ai_agents(id), kind text NOT NULL, status text NOT NULL DEFAULT 'pending', manifest jsonb NOT NULL DEFAULT '{}', storage_path text, error text, created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
GRANT SELECT ON public.ai_agent_jobs TO authenticated;
GRANT ALL ON public.ai_agent_jobs TO service_role;
REVOKE ALL ON public.ai_agent_jobs FROM anon;
ALTER TABLE public.ai_agent_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY developer_own_jobs ON public.ai_agent_jobs FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'developer') AND owner_id=auth.uid());
CREATE TABLE public.ai_agent_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, agent_id uuid REFERENCES public.ai_agents(id), actor_id uuid NOT NULL, action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ai_agent_audit TO authenticated;
GRANT ALL ON public.ai_agent_audit TO service_role;
REVOKE ALL ON public.ai_agent_audit FROM anon;
ALTER TABLE public.ai_agent_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY developer_audit ON public.ai_agent_audit FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'developer'));
CREATE FUNCTION public.ai_agent_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN RAISE EXCEPTION 'Historical records are immutable; append a new event'; END $$;
CREATE TRIGGER ai_versions_immutable BEFORE UPDATE OR DELETE ON public.ai_agent_versions FOR EACH ROW EXECUTE FUNCTION public.ai_agent_immutable();
CREATE TRIGGER ai_events_immutable BEFORE UPDATE OR DELETE ON public.ai_agent_events FOR EACH ROW EXECUTE FUNCTION public.ai_agent_immutable();
CREATE TRIGGER ai_audit_immutable BEFORE UPDATE OR DELETE ON public.ai_agent_audit FOR EACH ROW EXECUTE FUNCTION public.ai_agent_immutable();
CREATE FUNCTION public.ai_agent_admin_change(p_actor uuid,p_agent uuid,p_action text,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.ai_agents; v public.ai_agent_versions; k text; n integer;
BEGIN
IF NOT public.has_role(p_actor,'developer') OR EXISTS(SELECT 1 FROM public.user_admin_state WHERE user_id=p_actor AND NOT enabled) THEN RAISE EXCEPTION 'Developer access required'; END IF;
IF p_action='create' THEN
 INSERT INTO public.ai_agents(identifier,name,description,responsibilities,environment,created_by,builtin_key) VALUES(p_data->>'identifier',p_data->>'name',coalesce(p_data->>'description',''),coalesce(p_data->>'responsibilities',''),'testing',p_actor,p_data->>'builtinKey') RETURNING * INTO a;
ELSE
 SELECT * INTO a FROM public.ai_agents WHERE id=p_agent FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Agent not found'; END IF;
END IF;
IF p_action='edit' THEN UPDATE public.ai_agents SET name=p_data->>'name',description=coalesce(p_data->>'description',''),responsibilities=coalesce(p_data->>'responsibilities',''),retention_days=coalesce((p_data->>'retentionDays')::integer,retention_days),updated_at=now() WHERE id=a.id;
ELSIF p_action='status' THEN UPDATE public.ai_agents SET status=p_data->>'status',updated_at=now() WHERE id=a.id;
ELSIF p_action IN ('configuration','prompt') THEN
 k:=p_action; SELECT coalesce(max(version),0)+1 INTO n FROM public.ai_agent_versions WHERE agent_id=a.id AND kind=k;
 INSERT INTO public.ai_agent_versions(agent_id,kind,version,content,checksum,notes,author_id) VALUES(a.id,k,n,p_data->'content',p_data->>'checksum',coalesce(p_data->>'notes',''),p_actor) RETURNING * INTO v;
 UPDATE public.ai_agents SET updated_at=now() WHERE id=a.id;
ELSIF p_action='publish' THEN
 SELECT * INTO v FROM public.ai_agent_versions WHERE id=(p_data->>'versionId')::uuid AND agent_id=a.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Version not found'; END IF;
 INSERT INTO public.ai_agent_events(agent_id,owner_id,kind,version_id,payload,idempotency_key) VALUES(a.id,p_actor,'publish',v.id,jsonb_build_object('kind',v.kind),'publish:'||gen_random_uuid());
 UPDATE public.ai_agents SET updated_at=now() WHERE id=a.id;
ELSIF p_action NOT IN ('create','edit','status') THEN RAISE EXCEPTION 'Unknown action'; END IF;
INSERT INTO public.ai_agent_audit(agent_id,actor_id,action,detail) VALUES(a.id,p_actor,p_action,CASE WHEN p_action IN ('configuration','prompt') THEN jsonb_build_object('versionId',v.id,'version',v.version,'kind',v.kind,'notes',v.notes) ELSE p_data END);
RETURN jsonb_build_object('agentId',a.id,'versionId',v.id);
END $$;
REVOKE ALL ON FUNCTION public.ai_agent_admin_change(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_agent_admin_change(uuid,uuid,text,jsonb) TO service_role;
CREATE FUNCTION public.ai_agent_record_turn(p_actor uuid,p_agent uuid,p_conversation uuid,p_execution uuid,p_config uuid,p_prompt uuid,p_input text,p_key text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c uuid:=p_conversation; e bigint;
BEGIN
IF NOT public.has_role(p_actor,'developer') THEN RAISE EXCEPTION 'Developer required'; END IF;
PERFORM 1 FROM public.ai_agents WHERE id=p_agent FOR UPDATE;
IF EXISTS(SELECT 1 FROM public.ai_agent_events WHERE idempotency_key=p_key) THEN RAISE EXCEPTION 'Duplicate execution request'; END IF;
IF c IS NULL THEN INSERT INTO public.ai_agent_conversations(agent_id,owner_id,title) VALUES(p_agent,p_actor,left(p_input,80)) RETURNING id INTO c;
ELSIF NOT EXISTS(SELECT 1 FROM public.ai_agent_conversations WHERE id=c AND agent_id=p_agent AND owner_id=p_actor) THEN RAISE EXCEPTION 'Conversation scope mismatch'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.ai_agent_versions WHERE id=p_config AND agent_id=p_agent AND kind='configuration') OR NOT EXISTS(SELECT 1 FROM public.ai_agent_versions WHERE id=p_prompt AND agent_id=p_agent AND kind='prompt') THEN RAISE EXCEPTION 'Version scope mismatch'; END IF;
INSERT INTO public.ai_agent_events(agent_id,conversation_id,owner_id,kind,execution_id,version_id,payload,idempotency_key) VALUES(p_agent,c,p_actor,'execution_started',p_execution,p_config,jsonb_build_object('promptVersionId',p_prompt),p_key) RETURNING id INTO e;
INSERT INTO public.ai_agent_events(agent_id,conversation_id,owner_id,kind,execution_id,version_id,payload,idempotency_key) VALUES(p_agent,c,p_actor,'user_message',p_execution,p_prompt,jsonb_build_object('role','user','content',p_input),p_key||':input');
RETURN jsonb_build_object('conversationId',c,'eventId',e);
END $$;
REVOKE ALL ON FUNCTION public.ai_agent_record_turn(uuid,uuid,uuid,uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_agent_record_turn(uuid,uuid,uuid,uuid,uuid,uuid,text,text) TO service_role;
CREATE POLICY ai_package_owner_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='ai-agent-packages' AND public.has_role(auth.uid(),'developer') AND (storage.foldername(name))[1]=auth.uid()::text);
