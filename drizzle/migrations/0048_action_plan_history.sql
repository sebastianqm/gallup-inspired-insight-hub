-- HuddleUp migration: store and use action plan history (simulated and real).
-- Adds columns, tables, a view and access rules, and adds guards to existing functions.
-- It does not change or delete any existing row, and does not touch survey data.

-- 1. Simulation markers on every table the history touches
ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sim_batch_id text,
  ADD COLUMN IF NOT EXISTS source_wave_id text REFERENCES public.survey_waves(wave_id),
  ADD COLUMN IF NOT EXISTS recommended_sequence text,
  ADD COLUMN IF NOT EXISTS recommendation_explanation text,
  ADD COLUMN IF NOT EXISTS manager_change_summary text,
  ADD COLUMN IF NOT EXISTS size_exception boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS size_exception_reason text,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz;

ALTER TABLE public.plan_blocks
  ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sim_batch_id text,
  ADD COLUMN IF NOT EXISTS start_date date,
  ADD COLUMN IF NOT EXISTS completion_status text CHECK (completion_status IN ('completed', 'partial', 'not_done')),
  ADD COLUMN IF NOT EXISTS units_planned integer,
  ADD COLUMN IF NOT EXISTS units_done integer,
  ADD COLUMN IF NOT EXISTS completion_measure text,
  ADD COLUMN IF NOT EXISTS completed_at date;

ALTER TABLE public.plan_member_activity ALTER COLUMN user_id DROP NOT NULL;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['events', 'outcomes', 'signals', 'traces', 'coach_sessions', 'plan_member_activity'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false', t);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS sim_batch_id text', t);
  END LOOP;
END $$;

-- 2. New tables
CREATE TABLE IF NOT EXISTS public.plan_recommendations (
  plan_id text NOT NULL REFERENCES public.plans(plan_id) ON DELETE CASCADE,
  rank integer NOT NULL,
  block_id text NOT NULL REFERENCES public.blocks(block_id),
  score_relevance numeric, score_evidence numeric, score_effort numeric, score_learned numeric, score_final numeric,
  in_final_plan boolean NOT NULL DEFAULT false,
  manager_action text CHECK (manager_action IN ('kept', 'removed_or_replaced', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  is_simulated boolean NOT NULL DEFAULT false,
  sim_batch_id text,
  PRIMARY KEY (plan_id, rank)
);

CREATE TABLE IF NOT EXISTS public.plan_followups (
  plan_id text PRIMARY KEY REFERENCES public.plans(plan_id) ON DELETE CASCADE,
  focus_item text NOT NULL,
  followup_date date NOT NULL,
  pulse_sent_at timestamptz,
  pulse_closed_at timestamptz,
  reference_wave_id text REFERENCES public.survey_waves(wave_id),
  baseline_score numeric,
  pulse_score numeric,
  n_baseline integer,
  n_pulse integer,
  delta numeric,
  reference_wave_score numeric,
  reference_delta numeric,
  comparable boolean NOT NULL DEFAULT false,
  window_weeks integer,
  did_what_we_said text CHECK (did_what_we_said IN ('yes', 'partly', 'no')),
  made_difference text CHECK (made_difference IN ('yes', 'unsure', 'no')),
  answered_at timestamptz,
  answered_by text,
  execution_score numeric,
  participation numeric,
  is_simulated boolean NOT NULL DEFAULT false,
  sim_batch_id text
);

CREATE TABLE IF NOT EXISTS public.hr_plan_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id text NOT NULL REFERENCES public.plans(plan_id) ON DELETE CASCADE,
  team_id text NOT NULL REFERENCES public.teams(team_id),
  block_id text REFERENCES public.blocks(block_id),
  action text NOT NULL CHECK (action IN ('plan_reviewed', 'progress_checked', 'nudge_sent', 'escalation_received',
                                         'escalation_resolved', 'escalation_declined', 'followup_reviewed', 'support_offered')),
  detail text,
  actor_label text,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  is_simulated boolean NOT NULL DEFAULT false,
  sim_batch_id text
);

CREATE TABLE IF NOT EXISTS public.team_period_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id text NOT NULL REFERENCES public.teams(team_id),
  wave_id text NOT NULL REFERENCES public.survey_waves(wave_id),
  reviewed_on date,
  action text NOT NULL CHECK (action IN ('plan_created', 'plan_rejected', 'no_plan', 'plan_running', 'results_hidden')),
  plan_id text REFERENCES public.plans(plan_id) ON DELETE SET NULL,
  note text,
  lowest_items text[],
  suggested_focus text,
  chosen_focus text,
  created_at timestamptz NOT NULL DEFAULT now(),
  is_simulated boolean NOT NULL DEFAULT false,
  sim_batch_id text
);

-- 2b. Pulse answers for real plans. Individual answers are private: only server functions read them.
CREATE TABLE IF NOT EXISTS public.plan_pulse_answers (
  plan_id text NOT NULL REFERENCES public.plans(plan_id) ON DELETE CASCADE,
  employee_id text NOT NULL REFERENCES public.employees(employee_id),
  score integer NOT NULL CHECK (score BETWEEN 1 AND 5),
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_id, employee_id)
);
ALTER TABLE public.plan_pulse_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_pulse_answers FROM anon, authenticated;
GRANT ALL ON public.plan_pulse_answers TO service_role;

-- 3. Helper: true when a row is simulated history
CREATE OR REPLACE FUNCTION public.is_sim_row(r jsonb) RETURNS boolean
 LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$ SELECT coalesce((r->>'is_simulated')::boolean, false) $$;

-- 4. Simulated rows never send notifications, never queue AI learning jobs and never trip the one-plan-per-area check.
--    These are the live functions with one guard line added (and 'completed' added to the area check).
CREATE OR REPLACE FUNCTION public.enqueue_block_learning()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE pid text; rev text; why text;
BEGIN
 IF public.is_sim_row(to_jsonb(NEW)) THEN RETURN NEW; END IF;  -- simulated history never queues AI learning jobs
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
END $function$;

CREATE OR REPLACE FUNCTION public.guard_plan_lifecycle()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF public.is_sim_row(to_jsonb(NEW)) THEN RETURN NEW; END IF;  -- simulated history is inserted already closed
 PERFORM pg_advisory_xact_lock(hashtext(NEW.team_id));
 IF TG_OP = 'UPDATE' THEN
  IF OLD.status IN ('completed','removed') AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Completed and deleted plans are read-only.'; END IF;
  IF NEW.status = 'removed' AND OLD.status <> 'removed' AND NOT (OLD.status IN ('accepted','in_progress') OR (OLD.status = 'proposed' AND OLD.is_draft)) THEN RAISE EXCEPTION 'Only drafts, accepted and in-progress plans can be deleted.'; END IF;
  IF NEW.block_sequence IS DISTINCT FROM OLD.block_sequence AND OLD.status <> 'proposed' THEN RAISE EXCEPTION 'Only drafts and new plans can be edited.'; END IF;
 END IF;
 IF (TG_OP = 'INSERT' OR (NEW.status = 'in_progress' AND OLD.status <> 'in_progress')) AND NEW.status NOT IN ('removed','completed') AND EXISTS (SELECT 1 FROM public.plans p WHERE p.team_id = NEW.team_id AND p.focus_item = NEW.focus_item AND p.status = 'in_progress' AND p.plan_id <> NEW.plan_id) THEN RAISE EXCEPTION 'This area already has a plan in progress. Open that plan instead.'; END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.notify_domain_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE t text; r record; title_text text; body_text text; mod text; eid text; key_text text; category_text text; BEGIN IF public.is_sim_row(to_jsonb(NEW)) THEN RETURN NEW; END IF; IF TG_TABLE_NAME='signals' THEN t:=NEW.team_id; mod:='insights'; eid:=NEW.signal_id; title_text:='Team insight updated'; body_text:='A new team-level insight is available. Review the latest results.'; category_text:='insight'; ELSIF TG_TABLE_NAME='survey_waves' THEN mod:='insights'; eid:=NEW.wave_id; title_text:='New survey wave'; body_text:='New team survey results are available for review.'; category_text:='data'; ELSIF TG_TABLE_NAME='plans' THEN IF TG_OP='UPDATE' AND NEW.status=OLD.status AND NEW.is_draft=OLD.is_draft THEN RETURN NEW; END IF; t:=NEW.team_id;mod:='builder';eid:=NEW.plan_id;title_text:='Action plan updated';body_text:='Plan status: '||CASE WHEN NEW.is_draft THEN 'draft' ELSE NEW.status END;category_text:='plan'; ELSE mod:='library';eid:=NEW.block_id; IF TG_OP='UPDATE' AND NEW.maturity=OLD.maturity AND NEW.review_state=OLD.review_state AND NEW.status=OLD.status THEN RETURN NEW; END IF;title_text:='Block review or maturity changed';body_text:=NEW.name||' · '||NEW.maturity||' · '||NEW.review_state;category_text:='block'; END IF; key_text:=TG_TABLE_NAME||':'||eid||':'||gen_random_uuid()::text; FOR r IN SELECT DISTINCT ur.user_id FROM public.user_roles ur LEFT JOIN public.profiles p ON p.id=ur.user_id WHERE (mod='library' AND (ur.role IN ('developer','hr') OR (ur.role='manager' AND (p.team_id IN (SELECT pl.team_id FROM public.plans pl JOIN public.plan_blocks pb ON pl.plan_id=pb.plan_id WHERE coalesce(pb.replaced_by_block_id,pb.block_id)=eid) OR ur.user_id=(SELECT created_by FROM public.blocks WHERE block_id=eid))))) OR (mod<>'library' AND (ur.role IN ('developer','hr') OR (ur.role='manager' AND (t IS NULL OR p.team_id=t)))) LOOP INSERT INTO public.notifications(user_id,event_key,category,title,body,module,entity_id) VALUES(r.user_id,key_text,category_text,title_text,body_text,mod,eid) ON CONFLICT DO NOTHING; END LOOP; RETURN NEW; END $function$;

-- 5. Learning view the recommendation agent reads, per block and focus item. Real and simulated rows, with the simulated count shown.
CREATE OR REPLACE VIEW public.block_learning_stats WITH (security_invoker = on) AS
WITH rec AS (
  SELECT p.focus_item, r.block_id,
         count(*) AS times_recommended,
         count(*) FILTER (WHERE r.in_final_plan) AS times_accepted
  FROM public.plan_recommendations r JOIN public.plans p USING (plan_id)
  GROUP BY 1, 2
), used AS (
  SELECT p.focus_item, coalesce(pb.replaced_by_block_id, pb.block_id) AS block_id,
         count(*) AS times_in_plans,
         count(*) FILTER (WHERE pb.completion_status = 'completed') AS completed,
         count(*) FILTER (WHERE pb.completion_status = 'partial') AS partial,
         count(*) FILTER (WHERE pb.completion_status = 'not_done') AS not_done,
         count(f.plan_id) FILTER (WHERE f.comparable) AS outcomes,
         avg(f.delta) FILTER (WHERE f.comparable) AS avg_change,
         count(*) FILTER (WHERE f.comparable AND f.delta >= 0.10) AS improved,
         count(*) FILTER (WHERE f.comparable AND f.delta <= -0.10) AS worse,
         count(*) FILTER (WHERE p.is_simulated) AS simulated_plans
  FROM public.plan_blocks pb
  JOIN public.plans p USING (plan_id)
  LEFT JOIN public.plan_followups f USING (plan_id)
  WHERE pb.decision <> 'removed' AND p.status <> 'removed'
  GROUP BY 1, 2
)
SELECT coalesce(u.block_id, r.block_id) AS block_id,
       coalesce(u.focus_item, r.focus_item) AS focus_item,
       coalesce(r.times_recommended, 0) AS times_recommended,
       coalesce(r.times_accepted, 0) AS times_accepted,
       coalesce(u.times_in_plans, 0) AS times_in_plans,
       coalesce(u.completed, 0) AS completed,
       coalesce(u.partial, 0) AS partial,
       coalesce(u.not_done, 0) AS not_done,
       round(u.completed::numeric / nullif(u.completed + u.partial + u.not_done, 0), 2) AS completion_rate,
       coalesce(u.outcomes, 0) AS outcomes,
       round(u.avg_change, 2) AS avg_change,
       coalesce(u.improved, 0) AS improved,
       coalesce(u.worse, 0) AS worse,
       coalesce(u.simulated_plans, 0) AS simulated_plans
FROM used u FULL JOIN rec r ON r.block_id = u.block_id AND r.focus_item = u.focus_item;


-- 6. Simulated plans stay out of the automatic block ranking (top 15 protection and selection), the HR review of new block
--    proposals and the AI connection-learning context. These are the live functions with AND NOT p.is_simulated added.
CREATE OR REPLACE FUNCTION public.block_portfolio_metrics()
 RETURNS TABLE(block_id text, observations bigint, avg_delta numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT b.block_id,count(DISTINCT o.outcome_id),avg(o.delta) FROM public.blocks b LEFT JOIN public.plan_blocks pb ON coalesce(pb.replaced_by_block_id,pb.block_id)=b.block_id AND pb.decision<>'removed' LEFT JOIN public.plans p ON p.plan_id=pb.plan_id AND p.status<>'removed' AND NOT p.is_simulated LEFT JOIN public.outcomes o ON o.plan_id=p.plan_id AND (b.q12_item='any' OR o.metric_id=b.q12_item) AND o.comparable_flag AND o.window_days=84 AND o.n_baseline>=5 AND o.n_followup>=5 AND o.delta IS NOT NULL GROUP BY b.block_id $function$;

CREATE OR REPLACE FUNCTION public.block_review_metrics(p_ids text[], p_team text, p_item text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object('baseline', (SELECT mean_score FROM public.team_q12_scores WHERE team_id=p_team AND item_id=p_item AND NOT suppressed ORDER BY wave_id DESC LIMIT 1), 'blocks', coalesce((SELECT jsonb_agg(jsonb_build_object('block_id', b.block_id, 'cycles', b.cycles, 'avg_delta', b.avg_delta, 'points', b.points)) FROM (SELECT x.id block_id, count(o.outcome_id) cycles, avg(o.delta) avg_delta, coalesce(jsonb_agg(jsonb_build_object('date',p.created_at,'delta',o.delta) ORDER BY p.created_at) FILTER (WHERE o.outcome_id IS NOT NULL),'[]'::jsonb) points FROM unnest(p_ids) x(id) LEFT JOIN public.plan_blocks pb ON coalesce(pb.replaced_by_block_id,pb.block_id)=x.id AND pb.decision <> 'removed' LEFT JOIN public.plans p ON p.plan_id=pb.plan_id AND p.status <> 'removed' AND NOT p.is_simulated LEFT JOIN public.outcomes o ON o.plan_id=p.plan_id AND o.metric_id=p_item AND o.comparable_flag AND o.window_days=84 AND o.n_baseline >=5 AND o.n_followup>=5 AND o.delta IS NOT NULL GROUP BY x.id) b),'[]'::jsonb));
$function$;

CREATE OR REPLACE FUNCTION public.block_learning_context_v1(p_job uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
WITH seqs AS (
 SELECT p.plan_id,p.focus_item,array_agg(coalesce(pb.replaced_by_block_id,pb.block_id) ORDER BY pb.position) FILTER(WHERE pb.decision<>'removed' AND coalesce(pb.replaced_by_block_id,pb.block_id) NOT LIKE 'FUP\_%') AS seq
 FROM public.plans p LEFT JOIN public.plan_blocks pb ON pb.plan_id=p.plan_id WHERE p.status='completed' AND NOT p.is_simulated GROUP BY p.plan_id,p.focus_item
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
$function$;


-- 7. Access. Writes go through server functions (service role), like the rest of the app.
ALTER TABLE public.plan_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_plan_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_period_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Team plan recommendation access" ON public.plan_recommendations FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.plans p WHERE p.plan_id = plan_recommendations.plan_id));
CREATE POLICY "Team plan follow-up access" ON public.plan_followups FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.plans p WHERE p.plan_id = plan_followups.plan_id));
CREATE POLICY "Team or HR plan action access" ON public.hr_plan_actions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.plans p WHERE p.plan_id = hr_plan_actions.plan_id)
         OR public.has_role(auth.uid(), 'hr') OR public.has_role(auth.uid(), 'developer'));
CREATE POLICY "Team period review access" ON public.team_period_reviews FOR SELECT TO authenticated
  USING (team_id = (SELECT profiles.team_id FROM public.profiles WHERE profiles.id = auth.uid())
         AND (public.can_use_resource('module:builder') OR public.can_use_resource('module:followup')));

REVOKE ALL ON public.plan_recommendations, public.plan_followups, public.hr_plan_actions, public.team_period_reviews,
  public.block_learning_stats FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.plan_recommendations, public.plan_followups, public.hr_plan_actions,
  public.team_period_reviews FROM authenticated;
GRANT SELECT ON public.plan_recommendations, public.plan_followups, public.hr_plan_actions, public.team_period_reviews,
  public.block_learning_stats TO authenticated;
GRANT ALL ON public.plan_recommendations, public.plan_followups, public.hr_plan_actions, public.team_period_reviews TO service_role;
GRANT SELECT ON public.block_learning_stats TO service_role;

-- 8. Indexes
CREATE INDEX IF NOT EXISTS hr_plan_actions_plan_idx ON public.hr_plan_actions (plan_id);
CREATE INDEX IF NOT EXISTS hr_plan_actions_team_idx ON public.hr_plan_actions (team_id, created_at);
CREATE INDEX IF NOT EXISTS team_period_reviews_team_idx ON public.team_period_reviews (team_id, wave_id);
CREATE INDEX IF NOT EXISTS plans_simulated_idx ON public.plans (is_simulated);