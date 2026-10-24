CREATE TABLE public.library_settings (id boolean PRIMARY KEY DEFAULT true CHECK (id), max_active_blocks integer NOT NULL DEFAULT 20 CHECK (max_active_blocks > 0), updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.library_settings TO authenticated;
GRANT ALL ON public.library_settings TO service_role;
ALTER TABLE public.library_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY library_settings_read ON public.library_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'hr') OR public.has_role(auth.uid(), 'developer'));
ALTER TABLE public.blocks ADD COLUMN IF NOT EXISTS review_state text NOT NULL DEFAULT 'manual', ADD COLUMN IF NOT EXISTS review_details jsonb NOT NULL DEFAULT '{}'::jsonb, ADD COLUMN IF NOT EXISTS inactive_reason text;
ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS is_draft boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.enforce_active_block_limit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE lim integer; active_count integer;
BEGIN
 PERFORM pg_advisory_xact_lock(84202620);
 SELECT max_active_blocks INTO lim FROM public.library_settings WHERE id = true;
 lim := coalesce(lim,20);
 IF TG_TABLE_NAME = 'library_settings' THEN
   SELECT count(*) INTO active_count FROM public.blocks WHERE status = 'active';
   IF NEW.max_active_blocks < active_count THEN RAISE EXCEPTION 'There are % active blocks. Suspend blocks before lowering the limit.', active_count; END IF;
 ELSIF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
   SELECT count(*) INTO active_count FROM public.blocks WHERE status = 'active';
   IF active_count >= lim THEN RAISE EXCEPTION 'Active block limit reached (%). HR or Dev must suspend a block or raise the limit.', lim; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER blocks_capacity BEFORE INSERT OR UPDATE OF status ON public.blocks FOR EACH ROW EXECUTE FUNCTION public.enforce_active_block_limit();
CREATE TRIGGER settings_capacity BEFORE INSERT OR UPDATE ON public.library_settings FOR EACH ROW EXECUTE FUNCTION public.enforce_active_block_limit();
CREATE OR REPLACE FUNCTION public.guard_plan_lifecycle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext(NEW.team_id));
 IF TG_OP = 'UPDATE' THEN
  IF OLD.status IN ('completed','removed') AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Completed and deleted plans are read-only.'; END IF;
  IF NEW.status = 'removed' AND OLD.status <> 'removed' AND NOT (OLD.status IN ('accepted','in_progress') OR (OLD.status = 'proposed' AND OLD.is_draft)) THEN RAISE EXCEPTION 'Only drafts, accepted and in-progress plans can be deleted.'; END IF;
  IF NEW.block_sequence IS DISTINCT FROM OLD.block_sequence AND OLD.status <> 'proposed' THEN RAISE EXCEPTION 'Only drafts and new plans can be edited.'; END IF;
 END IF;
 IF (TG_OP = 'INSERT' OR (NEW.status = 'in_progress' AND OLD.status <> 'in_progress')) AND NEW.status <> 'removed' AND EXISTS (SELECT 1 FROM public.plans p WHERE p.team_id = NEW.team_id AND p.focus_item = NEW.focus_item AND p.status = 'in_progress' AND p.plan_id <> NEW.plan_id) THEN RAISE EXCEPTION 'This area already has a plan in progress. Open that plan instead.'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plans_lifecycle BEFORE INSERT OR UPDATE ON public.plans FOR EACH ROW EXECUTE FUNCTION public.guard_plan_lifecycle();
CREATE OR REPLACE FUNCTION public.block_review_metrics(p_ids text[], p_team text, p_item text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('baseline', (SELECT mean_score FROM public.team_q12_scores WHERE team_id=p_team AND item_id=p_item AND NOT suppressed ORDER BY wave_id DESC LIMIT 1), 'blocks', coalesce((SELECT jsonb_agg(jsonb_build_object('block_id', b.block_id, 'cycles', b.cycles, 'avg_delta', b.avg_delta, 'points', b.points)) FROM (SELECT x.id block_id, count(o.outcome_id) cycles, avg(o.delta) avg_delta, coalesce(jsonb_agg(jsonb_build_object('date',p.created_at,'delta',o.delta) ORDER BY p.created_at) FILTER (WHERE o.outcome_id IS NOT NULL),'[]'::jsonb) points FROM unnest(p_ids) x(id) LEFT JOIN public.plan_blocks pb ON coalesce(pb.replaced_by_block_id,pb.block_id)=x.id AND pb.decision <> 'removed' LEFT JOIN public.plans p ON p.plan_id=pb.plan_id AND p.status <> 'removed' LEFT JOIN public.outcomes o ON o.plan_id=p.plan_id AND o.metric_id=p_item AND o.comparable_flag AND o.window_days=84 AND o.n_baseline >=5 AND o.n_followup>=5 AND o.delta IS NOT NULL GROUP BY x.id) b),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.block_review_metrics(text[],text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.block_review_metrics(text[],text,text) TO service_role;