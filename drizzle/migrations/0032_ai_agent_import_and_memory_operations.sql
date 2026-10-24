CREATE FUNCTION public.ai_agent_rebuild_memory_index(p_actor uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NOT public.has_role(p_actor,'developer') THEN RAISE EXCEPTION 'Developer required'; END IF; REINDEX INDEX public.ai_agent_memory_search; RETURN true; END $$;
REVOKE ALL ON FUNCTION public.ai_agent_rebuild_memory_index(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_agent_rebuild_memory_index(uuid) TO service_role;
CREATE FUNCTION public.ai_agent_import_package(p_actor uuid,p_package jsonb,p_identifier text,p_restore uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a uuid; v jsonb; c jsonb; e jsonb; m jsonb; mapping jsonb:='{}'; conversations jsonb:='{}'; events jsonb:='{}'; oldkey text; newid uuid; eventid bigint; n integer; kind text; cfg jsonb; node record;
BEGIN
IF NOT public.has_role(p_actor,'developer') OR EXISTS(SELECT 1 FROM public.user_admin_state WHERE user_id=p_actor AND NOT enabled) THEN RAISE EXCEPTION 'Developer access required'; END IF;
IF p_package->>'ownerId' <> p_actor::text THEN RAISE EXCEPTION 'Package ownership mismatch'; END IF;
IF p_restore IS NULL THEN INSERT INTO public.ai_agents(identifier,name,description,responsibilities,environment,created_by,retention_days) VALUES(p_identifier,p_package->'agent'->>'name',p_package->'agent'->>'description',p_package->'agent'->>'responsibilities','testing',p_actor,coalesce((p_package->'agent'->>'retentionDays')::integer,90)) RETURNING id INTO a;
ELSE SELECT id INTO a FROM public.ai_agents WHERE id=p_restore AND environment='testing' AND created_by=p_actor FOR UPDATE; IF a IS NULL THEN RAISE EXCEPTION 'Restore requires your own Testing agent'; END IF; END IF;
FOREACH kind IN ARRAY ARRAY['configuration','prompt'] LOOP
 FOR v IN SELECT value FROM jsonb_array_elements(CASE WHEN kind='configuration' THEN p_package->'configurations' ELSE p_package->'prompts' END) LOOP
 SELECT coalesce(max(version),0)+1 INTO n FROM public.ai_agent_versions WHERE agent_id=a AND ai_agent_versions.kind=kind;
 INSERT INTO public.ai_agent_versions(agent_id,kind,version,content,checksum,notes,author_id) VALUES(a,kind,n,v->'content',md5((v->'content')::text),'Imported: '||coalesce(v->>'notes',''),p_actor) RETURNING id INTO newid;
 FOR node IN SELECT key,value FROM jsonb_each(p_package->'versionMap') LOOP IF node.value->>'kind'=kind AND node.value->>'version'=v->>'version' THEN mapping:=mapping||jsonb_build_object(node.key,newid); END IF; END LOOP;
 END LOOP;
END LOOP;
FOR c IN SELECT value FROM jsonb_array_elements(p_package->'conversations') LOOP
 INSERT INTO public.ai_agent_conversations(agent_id,owner_id,title,created_at) VALUES(a,p_actor,c->>'title',(c->>'created_at')::timestamptz) RETURNING id INTO newid;
 conversations:=conversations||jsonb_build_object(c->>'id',newid);
END LOOP;
FOR e IN SELECT value FROM jsonb_array_elements(p_package->'events') LOOP
 cfg:=e->'payload';
 IF cfg ? 'promptVersionId' THEN cfg:=jsonb_set(cfg,'{promptVersionId}',coalesce(mapping->(cfg->>'promptVersionId'),'null'::jsonb)); END IF;
 IF cfg ? 'eventId' THEN cfg:=jsonb_set(cfg,'{eventId}',coalesce(events->(cfg->>'eventId'),'null'::jsonb)); END IF;
 INSERT INTO public.ai_agent_events(agent_id,owner_id,conversation_id,kind,execution_id,version_id,payload,idempotency_key,created_at) VALUES(a,p_actor,(conversations->>(e->>'conversation_id'))::uuid,CASE WHEN e->>'kind'='publish' THEN 'imported_publication' ELSE e->>'kind' END,(e->>'execution_id')::uuid,(mapping->>(e->>'version_id'))::uuid,cfg,'import:'||gen_random_uuid(),(e->>'created_at')::timestamptz) RETURNING id INTO eventid;
 events:=events||jsonb_build_object(e->>'id',eventid);
END LOOP;
FOR m IN SELECT value FROM jsonb_array_elements(p_package->'memory') LOOP
 INSERT INTO public.ai_agent_memory(agent_id,owner_id,conversation_id,source_event_id,kind,content,confidence,created_at) VALUES(a,p_actor,(conversations->>(m->>'conversation_id'))::uuid,(events->>(m->>'source_event_id'))::bigint,m->>'kind',m->>'content','unverified',(m->>'created_at')::timestamptz);
END LOOP;
INSERT INTO public.ai_agent_audit(agent_id,actor_id,action,detail) VALUES(a,p_actor,'import',jsonb_build_object('sourceIdentifier',p_package->'agent'->>'identifier','strategy',CASE WHEN p_restore IS NULL THEN 'new_testing_agent' ELSE 'append_testing_versions' END));
RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.ai_agent_import_package(uuid,jsonb,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_agent_import_package(uuid,jsonb,text,uuid) TO service_role;
