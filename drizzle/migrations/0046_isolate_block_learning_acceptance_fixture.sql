CREATE OR REPLACE FUNCTION public.block_learning_acceptance_checks() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pid text:='LEARNING_CHECK_'||gen_random_uuid(); fixture_team text; fixture_item text; inserted boolean:=false; repeated boolean:=false; late boolean:=false; small_hidden boolean:=false; locked boolean:=false; immutable boolean:=false; claim jsonb; second jsonb;
BEGIN
 SELECT t.team_id,'Q'||lpad(q::text,2,'0') INTO fixture_team,fixture_item FROM public.teams t CROSS JOIN generate_series(1,12) q WHERE NOT EXISTS(SELECT 1 FROM public.plans p WHERE p.team_id=t.team_id AND p.focus_item='Q'||lpad(q::text,2,'0') AND p.status='in_progress') ORDER BY t.team_id,q LIMIT 1;
 IF fixture_team IS NULL THEN RAISE EXCEPTION 'No isolated fixture area available'; END IF;
 BEGIN
  INSERT INTO public.plans(plan_id,team_id,recommender_version,status,focus_item) VALUES(pid,fixture_team,'learning-check','completed',fixture_item);
  inserted:=(SELECT count(*)=1 FROM public.block_learning_jobs WHERE plan_id=pid);
  INSERT INTO public.block_learning_jobs(plan_id,revision,cause) VALUES(pid,'completion:v1','completion') ON CONFLICT DO NOTHING;
  repeated:=(SELECT count(*)=1 FROM public.block_learning_jobs WHERE plan_id=pid);
  INSERT INTO public.outcomes(plan_id,metric_id,delta,window_days,comparable_flag,n_baseline,n_followup) VALUES(pid,fixture_item,0.2,84,true,4,5);
  small_hidden:=(SELECT count(*)=1 FROM public.block_learning_jobs WHERE plan_id=pid);
  INSERT INTO public.outcomes(plan_id,metric_id,delta,window_days,comparable_flag,n_baseline,n_followup) VALUES(pid,fixture_item,0.2,84,true,5,5);
  late:=(SELECT count(*)=2 FROM public.block_learning_jobs WHERE plan_id=pid);
  claim:=public.claim_block_learning(pid);second:=public.claim_block_learning(pid);locked:=claim IS NOT NULL AND second IS NULL;
  BEGIN
   INSERT INTO public.block_connection_events(event_key,kind,from_block_id,to_block_id,reason) VALUES(pid,'suggested','A','B','Acceptance check only');
   UPDATE public.block_connection_events SET reason='changed' WHERE event_key=pid;
  EXCEPTION WHEN OTHERS THEN immutable:=true; END;
  RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Rollback isolated acceptance data';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN NULL;
 END;
 RETURN jsonb_build_object('completed_insert_queued',inserted,'duplicate_completion_skipped',repeated,'late_outcome_revision',late,'small_groups_excluded',small_hidden,'single_flight',locked,'immutable_history',immutable);
END $$;
REVOKE ALL ON FUNCTION public.block_learning_acceptance_checks() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.block_learning_acceptance_checks() TO service_role;