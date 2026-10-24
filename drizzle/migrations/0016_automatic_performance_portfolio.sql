ALTER TABLE public.library_settings ADD COLUMN performance_snapshot text, ADD COLUMN manual_selection_snapshot text;
CREATE OR REPLACE FUNCTION public.ranked_block_portfolio() RETURNS TABLE(block_id text, observations bigint, avg_delta numeric, performance_rank bigint, protected boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT m.block_id,m.observations,m.avg_delta,row_number() OVER(ORDER BY m.avg_delta DESC NULLS LAST,m.observations DESC,m.block_id),m.avg_delta IS NOT NULL AND m.observations>0 AND row_number() OVER(ORDER BY m.avg_delta DESC NULLS LAST,m.observations DESC,m.block_id)<=15 FROM public.block_portfolio_metrics() m JOIN public.blocks b USING(block_id) WHERE b.status<>'draft' AND b.review_state NOT IN ('pending','reviewing','rejected','auto_rejected')
$$;
REVOKE ALL ON FUNCTION public.ranked_block_portfolio() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.ranked_block_portfolio() TO service_role;
CREATE OR REPLACE FUNCTION public.protect_top_performers() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(84202620);
 IF current_setting('huddle.performance_reconcile',true)='on' THEN RETURN coalesce(NEW,OLD); END IF;
 IF TG_TABLE_NAME='library_settings' THEN
   IF NEW.max_active_blocks<15 THEN RAISE EXCEPTION 'The active limit cannot be below the protected top 15'; END IF;
 ELSE
   IF EXISTS(SELECT 1 FROM public.ranked_block_portfolio() r WHERE r.block_id=OLD.block_id AND r.protected) THEN
    IF TG_OP='DELETE' OR (to_jsonb(NEW)-'updated_at'-'updated_by') IS DISTINCT FROM (to_jsonb(OLD)-'updated_at'-'updated_by') THEN RAISE EXCEPTION 'Top 15 by observed performance is protected: no manual edits, suspension, removal or maturity changes'; END IF;
   END IF;
 END IF;
 RETURN coalesce(NEW,OLD);
END $$;
REVOKE ALL ON FUNCTION public.protect_top_performers() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER aa_protect_top15 BEFORE UPDATE OR DELETE ON public.blocks FOR EACH ROW EXECUTE FUNCTION public.protect_top_performers();
CREATE TRIGGER aa_protect_top15_limit BEFORE INSERT OR UPDATE ON public.library_settings FOR EACH ROW EXECUTE FUNCTION public.protect_top_performers();
CREATE OR REPLACE FUNCTION public.reconcile_block_performance() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE lim integer; snap text; previous text; manual_snap text; selected text[]; leaders text[]; b public.blocks%ROWTYPE; r record; expired boolean:=false; changes_count integer:=0; boundary text;
BEGIN
 PERFORM pg_advisory_xact_lock(84202620);
 SELECT max_active_blocks,performance_snapshot,manual_selection_snapshot INTO lim,previous,manual_snap FROM public.library_settings WHERE id=true FOR UPDATE; lim:=coalesce(lim,20);
 SELECT md5(coalesce(string_agg(block_id||':'||observations||':'||coalesce(avg_delta::text,'unknown'),'|' ORDER BY performance_rank),'')) INTO snap FROM public.ranked_block_portfolio();
 PERFORM set_config('huddle.performance_reconcile','on',true);
 FOR b IN SELECT * FROM public.blocks WHERE status='active' AND maturity='trial' AND trial_ends_at<=now() LOOP
  UPDATE public.blocks SET status='candidate',maturity='ready',inactive_reason='trial_expired',updated_at=now() WHERE block_id=b.block_id;
  INSERT INTO public.block_history(block_id,actor_label,action,changes) VALUES(b.block_id,'System · performance','trial_expired',jsonb_build_object('before',to_jsonb(b))); expired:=true;
 END LOOP;
 IF snap IS NOT DISTINCT FROM previous AND NOT expired THEN PERFORM set_config('huddle.performance_reconcile','off',true); RETURN jsonb_build_object('ok',true,'changed',0); END IF;
 SELECT coalesce(array_agg(block_id ORDER BY performance_rank),'{}') INTO leaders FROM public.ranked_block_portfolio() WHERE protected;
 selected:=leaders;
 IF manual_snap=snap THEN
  SELECT selected||coalesce(array_agg(block_id),'{}') INTO selected FROM public.blocks WHERE status='active' AND NOT(block_id=ANY(leaders)) AND (maturity<>'trial' OR trial_ends_at>now());
 ELSE
  SELECT selected||coalesce(array_agg(block_id ORDER BY performance_rank),'{}') INTO selected FROM (SELECT r.block_id,r.performance_rank FROM public.ranked_block_portfolio() r JOIN public.blocks b USING(block_id) WHERE NOT(r.block_id=ANY(leaders)) AND b.inactive_reason IS DISTINCT FROM 'trial_expired' AND NOT(b.maturity='trial' AND b.trial_ends_at<=now()) ORDER BY r.performance_rank LIMIT greatest(0,lim-cardinality(leaders))) tail;
 END IF;
 FOR b IN SELECT * FROM public.blocks WHERE status='active' AND NOT(block_id=ANY(selected)) LOOP
  UPDATE public.blocks SET status='candidate',maturity='ready',inactive_reason='poor_performance',updated_at=now() WHERE block_id=b.block_id;
  INSERT INTO public.block_history(block_id,actor_label,action,changes) VALUES(b.block_id,'System · performance','performance_deselected',jsonb_build_object('before',to_jsonb(b),'snapshot',snap)); changes_count:=changes_count+1;
 END LOOP;
 FOR b IN SELECT * FROM public.blocks WHERE block_id=ANY(selected) ORDER BY block_id LOOP
  IF b.status='active' THEN CONTINUE; END IF;
  UPDATE public.blocks SET status='active',maturity=CASE WHEN block_id=ANY(leaders) OR EXISTS(SELECT 1 FROM public.ranked_block_portfolio() r WHERE r.block_id=b.block_id AND r.observations>0 AND r.avg_delta IS NOT NULL) THEN 'established' ELSE 'trial' END,trial_started_at=now(),trial_ends_at=now()+interval '84 days',inactive_reason=NULL,updated_at=now() WHERE block_id=b.block_id;
  IF b.block_id<>'FUP_01' THEN INSERT INTO public.block_edges VALUES(b.block_id,'FUP_01') ON CONFLICT DO NOTHING; END IF;
  INSERT INTO public.block_history(block_id,actor_label,action,changes) VALUES(b.block_id,'System · performance','performance_selected',jsonb_build_object('before',to_jsonb(b),'snapshot',snap)); changes_count:=changes_count+1;
 END LOOP;
 UPDATE public.library_settings SET performance_snapshot=snap,manual_selection_snapshot=CASE WHEN manual_snap=snap THEN manual_snap ELSE NULL END WHERE id=true;
 SELECT string_agg('#'||performance_rank||' '||b.name||': '||coalesce(avg_delta::text,'no observations'),' · ' ORDER BY performance_rank) INTO boundary FROM public.ranked_block_portfolio() r JOIN public.blocks b USING(block_id) WHERE performance_rank BETWEEN 16 AND lim+1;
 IF snap IS DISTINCT FROM previous OR expired THEN
  FOR r IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('hr','developer') AND NOT EXISTS(SELECT 1 FROM public.user_admin_state s WHERE s.user_id=ur.user_id AND NOT s.enabled) LOOP
   INSERT INTO public.notifications(user_id,event_key,category,title,body,module) VALUES(r.user_id,'performance:'||snap||':'||coalesce(previous,'initial')||':'||expired::text,'performance','Automatic performance selection reviewed','Top 15 measured performers are protected. Last positions: '||coalesce(boundary,'Not enough observed performance yet.')||'. HR / Dev can adjust unprotected positions; no observations is not zero.','library') ON CONFLICT DO NOTHING;
  END LOOP;
 END IF;
 PERFORM set_config('huddle.performance_reconcile','off',true);
 RETURN jsonb_build_object('ok',true,'changed',changes_count);
END $$;
REVOKE ALL ON FUNCTION public.reconcile_block_performance() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.reconcile_block_performance() TO service_role;
CREATE OR REPLACE FUNCTION public.performance_domain_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF current_setting('huddle.performance_reconcile',true) IS DISTINCT FROM 'on' THEN PERFORM public.reconcile_block_performance(); END IF; RETURN NULL; END $$;
REVOKE ALL ON FUNCTION public.performance_domain_changed() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER performance_outcomes AFTER INSERT OR UPDATE OR DELETE ON public.outcomes FOR EACH STATEMENT EXECUTE FUNCTION public.performance_domain_changed();
CREATE TRIGGER performance_plan_blocks AFTER INSERT OR UPDATE OR DELETE ON public.plan_blocks FOR EACH STATEMENT EXECUTE FUNCTION public.performance_domain_changed();
CREATE TRIGGER performance_plans AFTER UPDATE OR DELETE ON public.plans FOR EACH STATEMENT EXECUTE FUNCTION public.performance_domain_changed();
CREATE OR REPLACE FUNCTION public.remember_manual_portfolio() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF current_setting('huddle.performance_reconcile',true) IS DISTINCT FROM 'on' AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.maturity IS DISTINCT FROM OLD.maturity OR NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at) AND NEW.updated_by IS NOT NULL THEN UPDATE public.library_settings SET manual_selection_snapshot=performance_snapshot WHERE id=true; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.remember_manual_portfolio() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER remember_manual_portfolio AFTER UPDATE ON public.blocks FOR EACH ROW EXECUTE FUNCTION public.remember_manual_portfolio();