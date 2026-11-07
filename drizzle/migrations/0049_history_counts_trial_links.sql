-- HuddleUp migration 0049: the history counts like real data, Follow-up results of any length count,
-- and the block agent's suggested connections become trial links with their own results.
-- It does not change or delete any existing row.

-- 1. A plan's Follow-up result: any outcome of a plan that has a Follow-up row, or a legacy 12-week (84-day) outcome.
CREATE OR REPLACE FUNCTION public.counts_as_followup(p_plan text, p_window integer) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT coalesce(p_window, 0) = 84 OR EXISTS (SELECT 1 FROM public.plan_followups f WHERE f.plan_id = p_plan) $$;

-- 2. Trial links: connections the block agent suggested that are not catalog links yet (and were not removed later).
CREATE OR REPLACE VIEW public.block_trial_links WITH (security_invoker = on) AS
SELECT DISTINCT ON (e.from_block_id, e.to_block_id) e.from_block_id, e.to_block_id, e.reason, e.created_at AS suggested_at
FROM public.block_connection_events e
WHERE e.kind = 'suggested'
  AND NOT EXISTS (SELECT 1 FROM public.block_edges b WHERE b.from_block_id = e.from_block_id AND b.to_block_id = e.to_block_id)
  AND NOT EXISTS (SELECT 1 FROM public.block_connection_events r WHERE r.kind = 'removed' AND r.from_block_id = e.from_block_id
                  AND r.to_block_id = e.to_block_id AND r.created_at > e.created_at)
ORDER BY e.from_block_id, e.to_block_id, e.created_at DESC;

-- 3. Connection strength: every pair of consecutive blocks used in a plan, per focus item, with completion and Follow-up results.
CREATE OR REPLACE VIEW public.block_connection_stats WITH (security_invoker = on) AS
WITH steps AS (
  SELECT p.plan_id, p.focus_item, p.is_simulated,
         coalesce(pb.replaced_by_block_id, pb.block_id) AS from_block_id,
         lead(coalesce(pb.replaced_by_block_id, pb.block_id)) OVER w AS to_block_id,
         pb.completion_status AS from_status,
         lead(pb.completion_status) OVER w AS to_status
  FROM public.plan_blocks pb JOIN public.plans p USING (plan_id)
  WHERE pb.decision <> 'removed' AND p.status <> 'removed'
  WINDOW w AS (PARTITION BY pb.plan_id ORDER BY pb.position)
), pairs AS (
  SELECT s.*, EXISTS (SELECT 1 FROM public.block_edges b WHERE b.from_block_id = s.from_block_id AND b.to_block_id = s.to_block_id) AS catalog_link
  FROM steps s WHERE s.to_block_id IS NOT NULL
)
SELECT x.from_block_id, x.to_block_id, x.focus_item, x.catalog_link,
       count(*) AS times_used,
       count(*) FILTER (WHERE x.from_status = 'completed' AND x.to_status = 'completed') AS both_completed,
       count(f.plan_id) FILTER (WHERE f.comparable) AS outcomes,
       round(avg(f.delta) FILTER (WHERE f.comparable), 2) AS avg_change,
       count(*) FILTER (WHERE f.comparable AND f.delta >= 0.10) AS improved,
       count(*) FILTER (WHERE f.comparable AND f.delta <= -0.10) AS worse,
       count(*) FILTER (WHERE x.is_simulated) AS simulated_plans
FROM pairs x LEFT JOIN public.plan_followups f USING (plan_id)
GROUP BY x.from_block_id, x.to_block_id, x.focus_item, x.catalog_link;

-- 4. The history counts in the automatic block ranking, the HR review of new blocks and the block agent's learning,
--    and Follow-up results of any length count (real plans now close with their own window, not always 84 days).
CREATE OR REPLACE FUNCTION public.block_portfolio_metrics()
 RETURNS TABLE(block_id text, observations bigint, avg_delta numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT b.block_id,count(DISTINCT o.outcome_id),avg(o.delta) FROM public.blocks b LEFT JOIN public.plan_blocks pb ON coalesce(pb.replaced_by_block_id,pb.block_id)=b.block_id AND pb.decision<>'removed' LEFT JOIN public.plans p ON p.plan_id=pb.plan_id AND p.status<>'removed' LEFT JOIN public.outcomes o ON o.plan_id=p.plan_id AND (b.q12_item='any' OR o.metric_id=b.q12_item) AND o.comparable_flag AND public.counts_as_followup(o.plan_id, o.window_days) AND o.n_baseline>=5 AND o.n_followup>=5 AND o.delta IS NOT NULL GROUP BY b.block_id $function$;

CREATE OR REPLACE FUNCTION public.block_review_metrics(p_ids text[], p_team text, p_item text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object('baseline', (SELECT mean_score FROM public.team_q12_scores WHERE team_id=p_team AND item_id=p_item AND NOT suppressed ORDER BY wave_id DESC LIMIT 1), 'blocks', coalesce((SELECT jsonb_agg(jsonb_build_object('block_id', b.block_id, 'cycles', b.cycles, 'avg_delta', b.avg_delta, 'points', b.points)) FROM (SELECT x.id block_id, count(o.outcome_id) cycles, avg(o.delta) avg_delta, coalesce(jsonb_agg(jsonb_build_object('date',p.created_at,'delta',o.delta) ORDER BY p.created_at) FILTER (WHERE o.outcome_id IS NOT NULL),'[]'::jsonb) points FROM unnest(p_ids) x(id) LEFT JOIN public.plan_blocks pb ON coalesce(pb.replaced_by_block_id,pb.block_id)=x.id AND pb.decision <> 'removed' LEFT JOIN public.plans p ON p.plan_id=pb.plan_id AND p.status <> 'removed' LEFT JOIN public.outcomes o ON o.plan_id=p.plan_id AND o.metric_id=p_item AND o.comparable_flag AND public.counts_as_followup(o.plan_id, o.window_days) AND o.n_baseline >=5 AND o.n_followup>=5 AND o.delta IS NOT NULL GROUP BY x.id) b),'[]'::jsonb));
$function$;

CREATE OR REPLACE FUNCTION public.block_learning_context_v1(p_job uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
WITH seqs AS (
 SELECT p.plan_id,p.focus_item,array_agg(coalesce(pb.replaced_by_block_id,pb.block_id) ORDER BY pb.position) FILTER(WHERE pb.decision<>'removed' AND coalesce(pb.replaced_by_block_id,pb.block_id) NOT LIKE 'FUP\_%') AS seq
 FROM public.plans p LEFT JOIN public.plan_blocks pb ON pb.plan_id=p.plan_id WHERE p.status='completed' GROUP BY p.plan_id,p.focus_item
), hist AS (
 SELECT s.seq,o.metric_id,count(DISTINCT o.plan_id) AS cycles,avg(o.delta) AS avg_delta,min(o.delta) AS min_delta,max(o.delta) AS max_delta
 FROM seqs s JOIN public.outcomes o ON o.plan_id=s.plan_id AND o.metric_id=s.focus_item WHERE o.comparable_flag AND public.counts_as_followup(o.plan_id, o.window_days) AND o.n_baseline>=5 AND o.n_followup>=5 AND o.delta IS NOT NULL AND cardinality(s.seq)>0 GROUP BY s.seq,o.metric_id
), evidence AS (SELECT *, 'history:'||md5(seq::text||metric_id) AS ref FROM hist ORDER BY cycles DESC,seq::text LIMIT 200)
SELECT jsonb_build_object(
 'completed_sequence',coalesce((SELECT to_jsonb(seq) FROM seqs WHERE plan_id=j.plan_id),'[]'),
 'has_outcome',EXISTS(SELECT 1 FROM public.outcomes o JOIN public.plans p ON p.plan_id=o.plan_id WHERE o.plan_id=j.plan_id AND o.metric_id=p.focus_item AND o.comparable_flag AND public.counts_as_followup(o.plan_id, o.window_days) AND o.n_baseline>=5 AND o.n_followup>=5 AND o.delta IS NOT NULL),
 'blocks',coalesce((SELECT jsonb_agg(jsonb_build_object('block_id',b.block_id,'name',b.name,'q12_item',b.q12_item,'status',b.status,'maturity',b.maturity,'trial_ends_at',b.trial_ends_at,'objective',b.objective,'instructions',b.instructions,'eligibility_rules',b.eligibility_rules,'evidence_source_ids',b.evidence_source_ids)) FROM public.blocks b WHERE b.status='active' AND b.block_id NOT LIKE 'FUP\_%'),'[]'),
 'edges',coalesce((SELECT jsonb_agg(to_jsonb(e)) FROM public.block_edges e),'[]'),
 'history',coalesce((SELECT jsonb_agg(jsonb_build_object('ref',ref,'sequence',seq,'metric_id',metric_id,'cycles',cycles,'avg_delta',avg_delta,'min_delta',min_delta,'max_delta',max_delta)) FROM evidence),'[]'),
 'historical_blocks',coalesce((SELECT jsonb_agg(jsonb_build_object('block_id',b.block_id,'name',b.name,'status',b.status,'objective',b.objective)) FROM public.blocks b WHERE b.status<>'active' AND b.block_id IN(SELECT unnest(seq) FROM evidence)),'[]'),
 'connection_history',coalesce((SELECT jsonb_agg(x) FROM (SELECT id,kind,from_block_id,to_block_id,reason,evidence_refs,created_at FROM public.block_connection_events ORDER BY created_at DESC LIMIT 200)x),'[]'),
 'sources',coalesce((SELECT jsonb_agg(jsonb_build_object('ref',s.source_id,'summary',s.summary)) FROM public.sources s WHERE EXISTS(SELECT 1 FROM public.blocks b WHERE b.status='active' AND s.source_id=ANY(b.evidence_source_ids))),'[]'),
 'connection_stats',coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM (SELECT * FROM public.block_connection_stats ORDER BY times_used DESC, from_block_id, to_block_id LIMIT 200) c),'[]'),
 'trial_links',coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM public.block_trial_links t),'[]'),
 'history_limit',200)
FROM public.block_learning_jobs j WHERE j.id=p_job;
$function$;

-- 5. Simulated history still never queues AI learning jobs; real Follow-up results now queue them.
CREATE OR REPLACE FUNCTION public.enqueue_block_learning()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE pid text; rev text; why text;
BEGIN
 IF public.is_sim_row(to_jsonb(NEW)) THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='plans' THEN
  IF NEW.status<>'completed' THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.status='completed' THEN RETURN NEW; END IF;
  pid:=NEW.plan_id;rev:='completion:v1';why:='completion';
 ELSE
  pid:=NEW.plan_id;
  IF pid IS NULL OR NOT EXISTS(SELECT 1 FROM public.plans WHERE plan_id=pid AND status='completed') THEN RETURN NEW; END IF;
  IF NOT NEW.comparable_flag OR coalesce(NEW.n_baseline,0)<5 OR coalesce(NEW.n_followup,0)<5 OR NEW.delta IS NULL OR NOT public.counts_as_followup(NEW.plan_id, NEW.window_days) THEN RETURN NEW; END IF;
  rev:='outcome:v1:'||NEW.outcome_id||':'||md5(to_jsonb(NEW)::text);why:='outcome';
 END IF;
 INSERT INTO public.block_learning_jobs(plan_id,revision,cause) VALUES(pid,rev,why) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $function$;

-- 6. Access
REVOKE ALL ON public.block_trial_links, public.block_connection_stats FROM anon;
GRANT SELECT ON public.block_trial_links, public.block_connection_stats TO authenticated, service_role;