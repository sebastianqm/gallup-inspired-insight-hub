CREATE TABLE public.plan_member_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id text NOT NULL REFERENCES public.plans(plan_id),
  employee_id text NOT NULL REFERENCES public.employees(employee_id),
  team_id text NOT NULL REFERENCES public.teams(team_id),
  sender_role text NOT NULL CHECK (sender_role IN ('manager','employee','system')),
  sender_id uuid,
  kind text NOT NULL DEFAULT 'message' CHECK (kind IN ('message','reminder')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plan_member_messages_thread ON public.plan_member_messages(plan_id, employee_id, created_at);
GRANT ALL ON public.plan_member_messages TO service_role;
REVOKE ALL ON public.plan_member_messages FROM anon, authenticated;
ALTER TABLE public.plan_member_messages ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.plan_member_messages_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Plan conversations are permanent and cannot be edited or deleted.'; END $$;
CREATE TRIGGER plan_member_messages_no_change BEFORE UPDATE OR DELETE ON public.plan_member_messages FOR EACH ROW EXECUTE FUNCTION public.plan_member_messages_immutable();