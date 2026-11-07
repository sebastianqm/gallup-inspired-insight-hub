-- 0051: let a manager reject a new recommendation.
-- Rejecting sets a proposed (not draft) plan to removed with decision 'rejected'.
-- (coalesce keeps a NULL decision from slipping past the check.)
-- Everything else in the guard stays the same: completed and deleted plans stay read-only,
-- deleting is still limited to drafts, accepted and in-progress plans, and simulated rows pass through.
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
  IF NEW.status = 'removed' AND OLD.status <> 'removed'
     AND NOT (OLD.status IN ('accepted','in_progress')
              OR (OLD.status = 'proposed' AND OLD.is_draft)
              OR (OLD.status = 'proposed' AND NOT OLD.is_draft AND coalesce(NEW.decision, '') = 'rejected')) THEN
   RAISE EXCEPTION 'Only drafts, accepted and in-progress plans can be deleted. A new recommendation can only be rejected.';
  END IF;
  IF NEW.block_sequence IS DISTINCT FROM OLD.block_sequence AND OLD.status <> 'proposed' THEN RAISE EXCEPTION 'Only drafts and new plans can be edited.'; END IF;
 END IF;
 IF (TG_OP = 'INSERT' OR (NEW.status = 'in_progress' AND OLD.status <> 'in_progress')) AND NEW.status NOT IN ('removed','completed') AND EXISTS (SELECT 1 FROM public.plans p WHERE p.team_id = NEW.team_id AND p.focus_item = NEW.focus_item AND p.status = 'in_progress' AND p.plan_id <> NEW.plan_id) THEN RAISE EXCEPTION 'This area already has a plan in progress. Open that plan instead.'; END IF;
 RETURN NEW;
END $function$;