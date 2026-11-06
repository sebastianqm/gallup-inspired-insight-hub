ALTER FUNCTION public.block_learning_context(uuid) RENAME TO block_learning_context_v1;
CREATE FUNCTION public.block_learning_context(p_job uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.block_learning_context_v1(p_job) || jsonb_build_object('focus_item',p.focus_item,'current_outcomes',coalesce((SELECT jsonb_agg(jsonb_build_object('metric_id',o.metric_id,'delta',o.delta,'window_days',o.window_days,'n_baseline',o.n_baseline,'n_followup',o.n_followup)) FROM public.outcomes o WHERE o.plan_id=j.plan_id AND o.metric_id=p.focus_item AND o.comparable_flag AND o.window_days=84 AND o.n_baseline>=5 AND o.n_followup>=5 AND o.delta IS NOT NULL),'[]'::jsonb)) FROM public.block_learning_jobs j JOIN public.plans p ON p.plan_id=j.plan_id WHERE j.id=p_job;
$$;
REVOKE ALL ON FUNCTION public.block_learning_context(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.block_learning_context(uuid) TO service_role;