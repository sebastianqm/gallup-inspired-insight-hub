ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS employee_id text REFERENCES public.employees(employee_id);
ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS accepted_at timestamptz;
UPDATE public.plans SET accepted_at = created_at WHERE accepted_at IS NULL AND status IN ('accepted','in_progress');
CREATE OR REPLACE FUNCTION public.stamp_plan_accepted() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.status='accepted' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'accepted') THEN NEW.accepted_at := now(); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS stamp_plan_accepted ON public.plans;
CREATE TRIGGER stamp_plan_accepted BEFORE INSERT OR UPDATE OF status ON public.plans FOR EACH ROW EXECUTE FUNCTION public.stamp_plan_accepted();

CREATE TABLE public.plan_member_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id text NOT NULL REFERENCES public.plans(plan_id) ON DELETE CASCADE,
  employee_id text NOT NULL REFERENCES public.employees(employee_id),
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('viewed','completed')),
  block_id text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, employee_id, kind, block_id)
);
GRANT SELECT ON public.plan_member_activity TO authenticated;
GRANT ALL ON public.plan_member_activity TO service_role;
ALTER TABLE public.plan_member_activity ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_member_activity ON public.plan_member_activity FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.start_due_plans() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
  UPDATE public.plans SET status='in_progress' WHERE status='accepted' AND accepted_at IS NOT NULL AND accepted_at <= now() - interval '24 hours';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.start_due_plans() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_due_plans() TO service_role;