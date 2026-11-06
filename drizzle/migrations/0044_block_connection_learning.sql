CREATE TABLE public.block_learning_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plan_id text NOT NULL, revision text NOT NULL, cause text NOT NULL CHECK(cause IN ('completion','outcome')), status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','running','completed','failed','paused')), created_at timestamptz NOT NULL DEFAULT now(), started_at timestamptz, finished_at timestamptz, lease_token uuid, lease_until timestamptz, context_snapshot jsonb, result jsonb, error text, model text, usage jsonb, UNIQUE(plan_id,revision)
);
GRANT ALL ON public.block_learning_jobs TO service_role;
REVOKE ALL ON public.block_learning_jobs FROM anon,authenticated;
ALTER TABLE public.block_learning_jobs ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.block_connection_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid, event_key text NOT NULL UNIQUE, kind text NOT NULL CHECK(kind IN ('baseline','added','removed','suggested')), from_block_id text NOT NULL, to_block_id text NOT NULL, reason text NOT NULL, evidence_refs jsonb NOT NULL DEFAULT '[]', snapshot jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.block_connection_events TO service_role;
REVOKE ALL ON public.block_connection_events FROM anon,authenticated;
ALTER TABLE public.block_connection_events ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER block_connection_history_immutable BEFORE UPDATE OR DELETE ON public.block_connection_events FOR EACH ROW EXECUTE FUNCTION public.ai_agent_immutable();
CREATE TABLE public.block_learning_control (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), paused boolean NOT NULL DEFAULT false, pause_reason text, lease_token uuid, lease_until timestamptz
);
GRANT ALL ON public.block_learning_control TO service_role;
REVOKE ALL ON public.block_learning_control FROM anon,authenticated;
ALTER TABLE public.block_learning_control ENABLE ROW LEVEL SECURITY;
CREATE INDEX block_learning_pending ON public.block_learning_jobs(created_at) WHERE status='pending';
CREATE OR REPLACE FUNCTION public.enqueue_block_learning() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pid text; rev text; why text;
BEGIN
 IF TG_TABLE_NAME='plans' THEN
  IF NEW.status<>'completed' THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.status='completed' THEN RETURN NEW; END IF;
  pid:=NEW.plan_id;rev:='completion:v1';why:='completion';
 ELSE
  pid:=NEW.plan_id;
  IF pid IS NULL OR NOT EXISTS(SELECT 1 FROM public.plans WHERE plan_id=pid AND status='completed') THEN RETURN NEW; END IF;
  IF NOT NEW.comparable_flag OR coalesce(NEW.n_baseline,0)<5 OR coalesce(NEW.n_followup,0)<5 OR NEW.delta IS NULL OR NEW.window_days<>84 THEN RETURN NEW; END IF;
  rev:='outcome:v1:'||NEW.outcome_id||':'||md5(to_jsonb(NEW)::text);why:='outcome';
 END IF;
 INSERT INTO public.block_learning_jobs(plan_id,revision,cause) VALUES(pid,rev,why) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_block_learning() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER plans_enqueue_learning AFTER INSERT OR UPDATE ON public.plans FOR EACH ROW EXECUTE FUNCTION public.enqueue_block_learning();
CREATE TRIGGER outcomes_enqueue_learning AFTER INSERT OR UPDATE ON public.outcomes FOR EACH ROW EXECUTE FUNCTION public.enqueue_block_learning();
CREATE OR REPLACE FUNCTION public.audit_block_connection() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' THEN
 INSERT INTO public.block_connection_events(event_key,kind,from_block_id,to_block_id,reason,snapshot) VALUES(gen_random_uuid()::text,'removed',OLD.from_block_id,OLD.to_block_id,'Connection removed from the live Action Graph',to_jsonb(OLD)); RETURN OLD;
 END IF;
 INSERT INTO public.block_connection_events(event_key,kind,from_block_id,to_block_id,reason,snapshot) VALUES(gen_random_uuid()::text,'added',NEW.from_block_id,NEW.to_block_id,'Connection added to the live Action Graph',to_jsonb(NEW)); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.audit_block_connection() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER block_edges_audit AFTER INSERT OR DELETE ON public.block_edges FOR EACH ROW EXECUTE FUNCTION public.audit_block_connection();
INSERT INTO public.block_connection_events(event_key,kind,from_block_id,to_block_id,reason,snapshot,created_at)
SELECT 'legacy:'||h.id,'added',h.block_id,h.changes->>'to',coalesce(h.changes->>'why','Imported library connection'),h.changes,h.created_at FROM public.block_history h WHERE h.action='edge_added' AND h.changes->>'to' IS NOT NULL ON CONFLICT DO NOTHING;
INSERT INTO public.block_connection_events(event_key,kind,from_block_id,to_block_id,reason,snapshot)
SELECT 'baseline:'||e.from_block_id||':'||e.to_block_id,'baseline',e.from_block_id,e.to_block_id,'Existing connection at learning installation; original creation date unknown',to_jsonb(e) FROM public.block_edges e WHERE NOT EXISTS(SELECT 1 FROM public.block_connection_events h WHERE h.from_block_id=e.from_block_id AND h.to_block_id=e.to_block_id) ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.claim_block_learning(p_plan text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE job public.block_learning_jobs; token uuid:=gen_random_uuid(); ctl public.block_learning_control;
BEGIN
 INSERT INTO public.block_learning_control(id) VALUES(true) ON CONFLICT DO NOTHING;
 SELECT * INTO ctl FROM public.block_learning_control WHERE id=true FOR UPDATE;
 IF ctl.paused OR ctl.lease_until>now() THEN RETURN NULL; END IF;
 -- An expired inference may already have been billed: require explicit recovery, never replay it.
 UPDATE public.block_learning_jobs SET status='failed',error='Interrupted execution: provider outcome unknown; not automatically replayed',finished_at=now() WHERE status='running' AND lease_until<=now();
 SELECT * INTO job FROM public.block_learning_jobs WHERE status='pending' AND (p_plan IS NULL OR plan_id=p_plan) ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF job.id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.block_learning_control SET lease_token=token,lease_until=now()+interval '5 minutes' WHERE id=true;
 UPDATE public.block_learning_jobs SET status='running',started_at=now(),lease_token=token,lease_until=now()+interval '5 minutes' WHERE id=job.id;
 RETURN jsonb_build_object('id',job.id,'plan_id',job.plan_id,'token',token,'cause',job.cause);
END $$;
REVOKE ALL ON FUNCTION public.claim_block_learning(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_block_learning(text) TO service_role;
CREATE OR REPLACE FUNCTION public.block_learning_context(p_job uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
WITH seqs AS (
 SELECT p.plan_id,p.focus_item,array_agg(coalesce(pb.replaced_by_block_id,pb.block_id) ORDER BY pb.position) FILTER(WHERE pb.decision<>'removed' AND coalesce(pb.replaced_by_block_id,pb.block_id) NOT LIKE 'FUP\_%') AS seq
 FROM public.plans p LEFT JOIN public.plan_blocks pb ON pb.plan_id=p.plan_id WHERE p.status='completed' GROUP BY p.plan_id,p.focus_item
), hist AS (
 SELECT s.seq,o.metric_id,count(DISTINCT o.plan_id) AS cycles,avg(o.delta) AS avg_delta,min(o.delta) AS min_delta,max(o.delta) AS max_delta
 FROM seqs s JOIN public.outcomes o ON o.plan_id=s.plan_id AND o.metric_id=s.focus_item WHERE o.comparable_flag AND o.window_days=84 AND o.n_baseline>=5 AND o.n_followup>=5 AND o.delta IS NOT NULL AND cardinality(s.seq)>0 GROUP BY s.seq,o.metric_id
), evidence AS (SELECT *, 'history:'||md5(seq::text||metric_id) AS ref FROM hist ORDER BY cycles DESC,seq::text LIMIT 200)
SELECT jsonb_build_object(
 'completed_sequence',coalesce((SELECT to_jsonb(seq) FROM seqs WHERE plan_id=j.plan_id),'[]'),
 'has_outcome',EXISTS(SELECT 1 FROM public.outcomes o JOIN public.plans p ON p.plan_id=o.plan_id WHERE o.plan_id=j.plan_id AND o.metric_id=p.focus_item AND o.comparable_flag AND o.window_days=84 AND o.n_baseline>=5 AND o.n_followup>=5 AND o.delta IS NOT NULL),
 'blocks',coalesce((SELECT jsonb_agg(jsonb_build_object('block_id',b.block_id,'name',b.name,'q12_item',b.q12_item,'status',b.status,'maturity',b.maturity,'trial_ends_at',b.trial_ends_at,'objective',b.objective,'instructions',b.instructions,'eligibility_rules',b.eligibility_rules,'evidence_source_ids',b.evidence_source_ids)) FROM public.blocks b WHERE b.status='active' AND b.block_id NOT LIKE 'FUP\_%'),'[]'),
 'edges',coalesce((SELECT jsonb_agg(to_jsonb(e)) FROM public.block_edges e),'[]'),
 'history',coalesce((SELECT jsonb_agg(jsonb_build_object('ref',ref,'sequence',seq,'metric_id',metric_id,'cycles',cycles,'avg_delta',avg_delta,'min_delta',min_delta,'max_delta',max_delta)) FROM evidence),'[]'),
 'historical_blocks',coalesce((SELECT jsonb_agg(jsonb_build_object('block_id',b.block_id,'name',b.name,'status',b.status,'objective',b.objective)) FROM public.blocks b WHERE b.status<>'active' AND b.block_id IN(SELECT unnest(seq) FROM evidence)),'[]'),
 'connection_history',coalesce((SELECT jsonb_agg(x) FROM (SELECT id,kind,from_block_id,to_block_id,reason,evidence_refs,created_at FROM public.block_connection_events ORDER BY created_at DESC LIMIT 200)x),'[]'),
 'sources',coalesce((SELECT jsonb_agg(jsonb_build_object('ref',s.source_id,'summary',s.summary)) FROM public.sources s WHERE EXISTS(SELECT 1 FROM public.blocks b WHERE b.status='active' AND s.source_id=ANY(b.evidence_source_ids))),'[]'),
 'history_limit',200)
FROM public.block_learning_jobs j WHERE j.id=p_job;
$$;
REVOKE ALL ON FUNCTION public.block_learning_context(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.block_learning_context(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.finish_block_learning(p_job uuid,p_token uuid,p_status text,p_result jsonb,p_error text DEFAULT NULL,p_pause boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.block_learning_jobs; suggestion jsonb;
BEGIN
 SELECT * INTO j FROM public.block_learning_jobs WHERE id=p_job AND status='running' AND lease_token=p_token FOR UPDATE;
 IF j.id IS NULL THEN RETURN false; END IF;
 IF p_status NOT IN ('completed','failed','paused') THEN RAISE EXCEPTION 'Invalid finish status'; END IF;
 IF p_status='completed' THEN
 FOR suggestion IN SELECT value FROM jsonb_array_elements(coalesce(p_result->'suggestions','[]')) LOOP
 IF NOT EXISTS(SELECT 1 FROM public.blocks WHERE block_id=suggestion->>'from' AND status='active' AND block_id NOT LIKE 'FUP\_%' AND (maturity<>'trial' OR trial_ends_at>now())) OR NOT EXISTS(SELECT 1 FROM public.blocks WHERE block_id=suggestion->>'to' AND status='active' AND block_id NOT LIKE 'FUP\_%' AND (maturity<>'trial' OR trial_ends_at>now())) THEN RAISE EXCEPTION 'Suggested endpoint is no longer active'; END IF;
 IF suggestion->>'from'=suggestion->>'to' OR EXISTS(SELECT 1 FROM public.block_edges WHERE from_block_id=suggestion->>'from' AND to_block_id=suggestion->>'to') THEN RAISE EXCEPTION 'Invalid or existing connection'; END IF;
 INSERT INTO public.block_connection_events(job_id,event_key,kind,from_block_id,to_block_id,reason,evidence_refs,snapshot) VALUES(p_job,p_job||':'||(suggestion->>'from')||':'||(suggestion->>'to'),'suggested',suggestion->>'from',suggestion->>'to',suggestion->>'reason',suggestion->'evidence_refs',suggestion) ON CONFLICT DO NOTHING;
 END LOOP;
 END IF;
 UPDATE public.block_learning_jobs SET status=p_status,finished_at=now(),result=p_result,error=p_error,model=p_result->>'model',usage=p_result->'usage',context_snapshot=p_result->'context' WHERE id=p_job;
 UPDATE public.block_learning_control SET lease_token=NULL,lease_until=NULL,paused=paused OR p_pause,pause_reason=CASE WHEN p_pause THEN p_error ELSE pause_reason END WHERE id=true AND lease_token=p_token;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.finish_block_learning(uuid,uuid,text,jsonb,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_block_learning(uuid,uuid,text,jsonb,text,boolean) TO service_role;