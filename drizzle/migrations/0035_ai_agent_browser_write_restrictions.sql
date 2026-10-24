REVOKE ALL ON public.ai_agents,public.ai_agent_versions,public.ai_agent_conversations,public.ai_agent_events,public.ai_agent_memory,public.ai_agent_jobs,public.ai_agent_audit FROM anon,authenticated;
GRANT SELECT ON public.ai_agents,public.ai_agent_versions,public.ai_agent_conversations,public.ai_agent_events,public.ai_agent_memory,public.ai_agent_jobs,public.ai_agent_audit TO authenticated;
GRANT ALL ON public.ai_agents,public.ai_agent_versions,public.ai_agent_conversations,public.ai_agent_events,public.ai_agent_memory,public.ai_agent_jobs,public.ai_agent_audit TO service_role;
REVOKE ALL ON FUNCTION public.ai_agent_immutable() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.ai_agent_record_turn(p_actor uuid,p_agent uuid,p_conversation uuid,p_execution uuid,p_config uuid,p_prompt uuid,p_input text,p_key text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c uuid:=p_conversation; e bigint; cfg jsonb; used bigint; runs bigint;
BEGIN
IF NOT public.has_role(p_actor,'developer') OR EXISTS(SELECT 1 FROM public.user_admin_state WHERE user_id=p_actor AND NOT enabled) THEN RAISE EXCEPTION 'Developer required'; END IF;
PERFORM 1 FROM public.ai_agents WHERE id=p_agent AND status NOT IN ('paused','archived') FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'Agent unavailable'; END IF;
IF EXISTS(SELECT 1 FROM public.ai_agent_events WHERE idempotency_key=p_key) THEN RAISE EXCEPTION 'Duplicate execution request'; END IF;
SELECT content INTO cfg FROM public.ai_agent_versions WHERE id=p_config AND agent_id=p_agent AND kind='configuration';
IF cfg IS NULL OR NOT EXISTS(SELECT 1 FROM public.ai_agent_versions WHERE id=p_prompt AND agent_id=p_agent AND kind='prompt') THEN RAISE EXCEPTION 'Version scope mismatch'; END IF;
SELECT count(*) INTO runs FROM public.ai_agent_events WHERE agent_id=p_agent AND owner_id=p_actor AND kind='execution_started';
SELECT coalesce(sum(coalesce((payload->>'inputTokens')::bigint,0)+coalesce((payload->>'outputTokens')::bigint,0)),0) INTO used FROM public.ai_agent_events WHERE agent_id=p_agent AND owner_id=p_actor AND kind='execution_completed';
IF runs>=coalesce((cfg->>'executionLimit')::bigint,100) OR used+coalesce((cfg->>'maxOutputTokens')::bigint,4096)>coalesce((cfg->>'tokenLimit')::bigint,100000) THEN RAISE EXCEPTION 'Agent allowance reached'; END IF;
IF c IS NULL THEN INSERT INTO public.ai_agent_conversations(agent_id,owner_id,title) VALUES(p_agent,p_actor,left(p_input,80)) RETURNING id INTO c;
ELSIF NOT EXISTS(SELECT 1 FROM public.ai_agent_conversations WHERE id=c AND agent_id=p_agent AND owner_id=p_actor) THEN RAISE EXCEPTION 'Conversation scope mismatch'; END IF;
INSERT INTO public.ai_agent_events(agent_id,conversation_id,owner_id,kind,execution_id,version_id,payload,idempotency_key) VALUES(p_agent,c,p_actor,'execution_started',p_execution,p_config,jsonb_build_object('promptVersionId',p_prompt),p_key) RETURNING id INTO e;
INSERT INTO public.ai_agent_events(agent_id,conversation_id,owner_id,kind,execution_id,version_id,payload,idempotency_key) VALUES(p_agent,c,p_actor,'user_message',p_execution,p_prompt,jsonb_build_object('role','user','content',p_input),p_key||':input');
RETURN jsonb_build_object('conversationId',c,'eventId',e);
END $$;
REVOKE ALL ON FUNCTION public.ai_agent_record_turn(uuid,uuid,uuid,uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_agent_record_turn(uuid,uuid,uuid,uuid,uuid,uuid,text,text) TO service_role;