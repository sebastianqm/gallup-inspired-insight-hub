CREATE TABLE public.ai_agent_production (
  agent_key text PRIMARY KEY,
  mode text NOT NULL DEFAULT 'builtin' CHECK (mode IN ('builtin','custom')),
  agent_id uuid,
  prompt_version_id uuid,
  config_version_id uuid,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.ai_agent_production TO service_role;
REVOKE ALL ON public.ai_agent_production FROM anon, authenticated;
ALTER TABLE public.ai_agent_production ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.ai_agent_production_history (
  id bigserial PRIMARY KEY,
  agent_key text NOT NULL,
  action text NOT NULL CHECK (action IN ('deploy','rollback','fallback')),
  agent_id uuid,
  prompt_version_id uuid,
  config_version_id uuid,
  actor_id uuid,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.ai_agent_production_history TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.ai_agent_production_history_id_seq TO service_role;
REVOKE ALL ON public.ai_agent_production_history FROM anon, authenticated;
ALTER TABLE public.ai_agent_production_history ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.ai_agent_production_history_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'Production deployment history is append-only'; END $$;
CREATE TRIGGER ai_agent_production_history_no_change BEFORE UPDATE OR DELETE ON public.ai_agent_production_history FOR EACH ROW EXECUTE FUNCTION public.ai_agent_production_history_immutable();

INSERT INTO public.ai_agent_production(agent_key, mode) VALUES ('coach','builtin') ON CONFLICT DO NOTHING;