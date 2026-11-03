CREATE OR REPLACE FUNCTION public.reconcile_block_performance()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE lim integer; snap text; previous text; manual_snap text; selected text[]; leaders text[]; b public.blocks%ROWTYPE; recipient record; expired boolean:=false; changes_count integer:=0; boundary text;
BEGIN
 PERFORM pg_advisory_xact_lock(84202620);
 SELECT max_active_blocks,performance_snapshot,manual_selection_snapshot INTO lim,previous,manual_snap FROM public.library_settings WHERE id=true FOR UPDATE; lim:=coalesce(lim,20);
 SELECT md5(lim::text||':'||coalesce(string_agg(block_id||':'||observations||':'||coalesce(avg_delta::text,'unknown'),'|' ORDER BY performance_rank),'')) INTO snap FROM public.ranked_block_portfolio();
 PERFORM set_config('huddle.performance_reconcile','on',true);
 FOR b IN SELECT * FROM public.blocks WHERE status='active' AND maturity='trial' AND trial_ends_at<=now() LOOP
  UPDATE public.blocks SET status='candidate',maturity='ready',inactive_reason='trial_expired',updated_at=now() WHERE block_id=b.block_id;
  INSERT INTO public.block_history(block_id,actor_label,action,changes) VALUES(b.block_id,'System · performance','trial_expired',jsonb_build_object('before',to_jsonb(b))); expired:=true;
 END LOOP;
 IF snap IS NOT DISTINCT FROM previous AND NOT expired THEN PERFORM set_config('huddle.performance_reconcile','off',true); RETURN jsonb_build_object('ok',true,'changed',0); END IF;
 -- Follow-up is a fixed system step, never a block: FUP_ blocks are excluded from automatic selection.
 -- Suspended blocks were explicitly retired by HR/Dev: automatic selection never overrides a human suspension.
 SELECT coalesce(array_agg(r.block_id ORDER BY r.performance_rank),'{}') INTO leaders FROM public.ranked_block_portfolio() r JOIN public.blocks catalog USING(block_id) WHERE r.protected AND catalog.status<>'suspended' AND catalog.block_id NOT LIKE 'FUP\_%';
 selected:=leaders;
 IF manual_snap=snap THEN
  SELECT selected||coalesce(array_agg(block_id),'{}') INTO selected FROM public.blocks WHERE status='active' AND NOT(block_id=ANY(leaders)) AND (maturity<>'trial' OR trial_ends_at>now());
 ELSE
  SELECT selected||coalesce(array_agg(block_id ORDER BY performance_rank),'{}') INTO selected FROM (SELECT r.block_id,r.performance_rank FROM public.ranked_block_portfolio() r JOIN public.blocks catalog USING(block_id) WHERE NOT(r.block_id=ANY(leaders)) AND catalog.status<>'suspended' AND catalog.block_id NOT LIKE 'FUP\_%' AND catalog.inactive_reason IS DISTINCT FROM 'trial_expired' AND NOT(catalog.maturity='trial' AND catalog.trial_ends_at<=now()) ORDER BY r.performance_rank LIMIT greatest(0,lim-cardinality(leaders))) tail;
 END IF;
 FOR b IN SELECT * FROM public.blocks WHERE status='active' AND NOT(block_id=ANY(selected)) LOOP
  UPDATE public.blocks SET status='candidate',maturity='ready',inactive_reason='poor_performance',updated_at=now() WHERE block_id=b.block_id;
  INSERT INTO public.block_history(block_id,actor_label,action,changes) VALUES(b.block_id,'System · performance','performance_deselected',jsonb_build_object('before',to_jsonb(b),'snapshot',snap)); changes_count:=changes_count+1;
 END LOOP;
 FOR b IN SELECT * FROM public.blocks WHERE block_id=ANY(selected) ORDER BY block_id LOOP
  IF b.status='active' THEN CONTINUE; END IF;
  UPDATE public.blocks SET status='active',maturity=CASE WHEN block_id=ANY(leaders) OR EXISTS(SELECT 1 FROM public.ranked_block_portfolio() r WHERE r.block_id=b.block_id AND r.observations>0 AND r.avg_delta IS NOT NULL) THEN 'established' ELSE 'trial' END,trial_started_at=now(),trial_ends_at=now()+interval '84 days',inactive_reason=NULL,updated_at=now() WHERE block_id=b.block_id;
  INSERT INTO public.block_history(block_id,actor_label,action,changes) VALUES(b.block_id,'System · performance','performance_selected',jsonb_build_object('before',to_jsonb(b),'snapshot',snap)); changes_count:=changes_count+1;
 END LOOP;
 UPDATE public.library_settings SET performance_snapshot=snap,manual_selection_snapshot=CASE WHEN manual_snap=snap THEN manual_snap ELSE NULL END WHERE id=true;
 SELECT string_agg('#'||performance_rank||' '||catalog.name||': '||coalesce(avg_delta::text,'no observations'),' · ' ORDER BY performance_rank) INTO boundary FROM public.ranked_block_portfolio() r JOIN public.blocks catalog USING(block_id) WHERE performance_rank BETWEEN 16 AND lim+1;
 IF snap IS DISTINCT FROM previous OR expired THEN
  FOR recipient IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('hr','developer') AND NOT EXISTS(SELECT 1 FROM public.user_admin_state s WHERE s.user_id=ur.user_id AND NOT s.enabled) LOOP
   INSERT INTO public.notifications(user_id,event_key,category,title,body,module) VALUES(recipient.user_id,'performance:'||snap||':'||coalesce(previous,'initial')||':'||expired::text,'performance','Automatic performance selection reviewed','Top 15 measured performers are protected. Last positions: '||coalesce(boundary,'Not enough observed performance yet.')||'. HR / Dev can adjust unprotected positions; no observations is not zero.','library') ON CONFLICT DO NOTHING;
  END LOOP;
 END IF;
 PERFORM set_config('huddle.performance_reconcile','off',true);
 RETURN jsonb_build_object('ok',true,'changed',changes_count);
END $function$;