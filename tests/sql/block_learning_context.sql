-- Rollback-only check (run with the database SQL tool): block_learning_context returns the plan's own comparable
-- Follow-up result for any window length and nothing when fewer than 5 answered. The final RAISE undoes every change.
DO $$
DECLARE pid text; foc text; jid uuid; a jsonb; b jsonb; c jsonb;
BEGIN
 SELECT p.plan_id, p.focus_item INTO pid, foc FROM plans p JOIN plan_followups f USING(plan_id) WHERE p.focus_item IS NOT NULL LIMIT 1;
 DELETE FROM outcomes WHERE plan_id=pid AND metric_id=foc;
 INSERT INTO block_learning_jobs(plan_id,revision,cause,status,is_simulated) VALUES(pid,'test','completion','completed',true) RETURNING id INTO jid;
 INSERT INTO outcomes(plan_id,metric_id,baseline,followup,delta,window_days,comparable_flag,n_baseline,n_followup,team_id) SELECT pid,foc,3.5,3.9,0.4,42,true,6,6,team_id FROM plans WHERE plan_id=pid;
 a := block_learning_context(jid)->'current_outcomes';
 UPDATE outcomes SET window_days=63 WHERE plan_id=pid AND metric_id=foc;
 b := block_learning_context(jid)->'current_outcomes';
 UPDATE outcomes SET n_followup=4 WHERE plan_id=pid AND metric_id=foc;
 c := block_learning_context(jid)->'current_outcomes';
 IF jsonb_array_length(a)<>1 OR jsonb_array_length(b)<>1 OR jsonb_array_length(c)<>0 THEN RAISE EXCEPTION 'FAIL w42=% w63=% n4=%',a,b,c; END IF;
 RAISE EXCEPTION 'PASS (rolled back)';
END $$;
