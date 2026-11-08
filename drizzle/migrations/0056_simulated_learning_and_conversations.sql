-- 0056: simulated learning history, pulse answers and plan conversations can be marked and removed.
-- Real rows stay permanent. Only rows marked is_simulated can be deleted, and nothing can be updated.
ALTER TABLE public.block_learning_jobs ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false;
ALTER TABLE public.block_learning_jobs ADD COLUMN IF NOT EXISTS sim_batch_id text;
ALTER TABLE public.block_connection_events ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false;
ALTER TABLE public.block_connection_events ADD COLUMN IF NOT EXISTS sim_batch_id text;
ALTER TABLE public.plan_member_messages ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false;
ALTER TABLE public.plan_member_messages ADD COLUMN IF NOT EXISTS sim_batch_id text;
ALTER TABLE public.plan_pulse_answers ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false;
ALTER TABLE public.plan_pulse_answers ADD COLUMN IF NOT EXISTS sim_batch_id text;

CREATE OR REPLACE FUNCTION public.block_connection_events_guard()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_OP = 'DELETE' AND OLD.is_simulated THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'Historical records are immutable; append a new event';
END $function$;
DROP TRIGGER IF EXISTS block_connection_history_immutable ON public.block_connection_events;
CREATE TRIGGER block_connection_history_immutable BEFORE DELETE OR UPDATE ON public.block_connection_events
 FOR EACH ROW EXECUTE FUNCTION public.block_connection_events_guard();

CREATE OR REPLACE FUNCTION public.plan_member_messages_immutable()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_OP = 'DELETE' AND OLD.is_simulated THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'Plan conversations are permanent and cannot be edited or deleted.';
END $function$;

-- The learning runner never claims or fails a simulated job.
CREATE OR REPLACE FUNCTION public.claim_block_learning(p_plan text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE job public.block_learning_jobs; token uuid:=gen_random_uuid(); ctl public.block_learning_control;
BEGIN
 INSERT INTO public.block_learning_control(id) VALUES(true) ON CONFLICT DO NOTHING;
 SELECT * INTO ctl FROM public.block_learning_control WHERE id=true FOR UPDATE;
 IF ctl.paused OR ctl.lease_until>now() THEN RETURN NULL; END IF;
 -- An expired inference may already have been billed: require explicit recovery, never replay it.
 UPDATE public.block_learning_jobs SET status='failed',error='Interrupted execution: provider outcome unknown; not automatically replayed',finished_at=now() WHERE status='running' AND lease_until<=now() AND NOT is_simulated;
 SELECT * INTO job FROM public.block_learning_jobs WHERE status='pending' AND NOT is_simulated AND (p_plan IS NULL OR plan_id=p_plan) ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF job.id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.block_learning_control SET lease_token=token,lease_until=now()+interval '5 minutes' WHERE id=true;
 UPDATE public.block_learning_jobs SET status='running',started_at=now(),lease_token=token,lease_until=now()+interval '5 minutes' WHERE id=job.id;
 RETURN jsonb_build_object('id',job.id,'plan_id',job.plan_id,'token',token,'cause',job.cause);
END $function$;

-- The block agent must see the plan's own Follow-up result. block_learning_context still filtered current_outcomes
-- by the legacy 84-day window, so every plan closed through the Follow-up step looked like "current result unavailable".
CREATE OR REPLACE FUNCTION public.block_learning_context(p_job uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT public.block_learning_context_v1(p_job) || jsonb_build_object('focus_item',p.focus_item,'current_outcomes',coalesce((SELECT jsonb_agg(jsonb_build_object('metric_id',o.metric_id,'delta',o.delta,'window_days',o.window_days,'n_baseline',o.n_baseline,'n_followup',o.n_followup)) FROM public.outcomes o WHERE o.plan_id=j.plan_id AND o.metric_id=p.focus_item AND o.comparable_flag AND public.counts_as_followup(o.plan_id, o.window_days) AND o.n_baseline>=5 AND o.n_followup>=5 AND o.delta IS NOT NULL),'[]'::jsonb)) FROM public.block_learning_jobs j JOIN public.plans p ON p.plan_id=j.plan_id WHERE j.id=p_job;
$function$;