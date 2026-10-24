CREATE OR REPLACE FUNCTION public.apply_block_review_decision(p_block_id text, p_action text, p_reason text, p_actor_id uuid, p_actor_label text, p_expected jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.blocks%ROWTYPE; next_status text; details jsonb; snap jsonb;
BEGIN
 IF p_action NOT IN ('approve','reject') THEN RAISE EXCEPTION 'Invalid review decision'; END IF;
 IF length(trim(coalesce(p_reason,''))) < 3 THEN RAISE EXCEPTION 'Add a review reason'; END IF;
 SELECT * INTO b FROM public.blocks WHERE block_id=p_block_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Block not found'; END IF;
 IF to_jsonb(b) IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Block changed. Refresh before reviewing'; END IF;
 IF b.status <> 'draft' OR b.review_state = 'reviewing' THEN RAISE EXCEPTION 'Only reviewed draft proposals can be decided'; END IF;
 next_status := CASE WHEN p_action='approve' THEN 'active' ELSE 'draft' END;
 details := coalesce(b.review_details,'{}'::jsonb) || jsonb_build_object('humanReason',p_reason);
 UPDATE public.blocks SET status=next_status, review_state=CASE WHEN p_action='approve' THEN 'approved' ELSE 'rejected' END, inactive_reason=CASE WHEN p_action='reject' THEN 'manual' ELSE NULL END, review_details=details, updated_by=p_actor_id, updated_at=now() WHERE block_id=p_block_id;
 IF p_action='approve' AND p_block_id <> 'FUP_01' THEN INSERT INTO public.block_edges(from_block_id,to_block_id) VALUES(p_block_id,'FUP_01') ON CONFLICT DO NOTHING; END IF;
 snap := jsonb_build_object('q12_item',b.q12_item,'name',b.name,'actor',b.actor,'objective',b.objective,'instructions',b.instructions,'duration_minutes',b.duration_minutes,'cadence',b.cadence,'measurement',b.measurement,'risk_notes',b.risk_notes,'engagement_need',b.engagement_need);
 INSERT INTO public.block_history(block_id,actor_id,actor_label,action,changes) VALUES(p_block_id,p_actor_id,p_actor_label,CASE WHEN p_action='approve' THEN 'approved' ELSE 'rejected' END,jsonb_build_object('status',jsonb_build_object('before',b.status,'after',next_status),'reason',p_reason,'learning',jsonb_build_object('version',1,'decision',p_action,'proposal',snap)));
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.apply_block_review_decision(text,text,text,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_block_review_decision(text,text,text,uuid,text,jsonb) TO service_role;