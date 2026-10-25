CREATE TABLE public.app_config_drafts (
  user_id uuid PRIMARY KEY,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.app_config_drafts TO service_role;
ALTER TABLE public.app_config_drafts ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.app_config_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version integer NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  summary jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published','rollback')),
  restored_from integer,
  author_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.app_config_versions TO service_role;
ALTER TABLE public.app_config_versions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.app_config_versions_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'Published app configuration versions are append-only'; END $$;
CREATE TRIGGER app_config_versions_no_change BEFORE UPDATE OR DELETE ON public.app_config_versions FOR EACH ROW EXECUTE FUNCTION public.app_config_versions_immutable();

CREATE TABLE public.app_media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot text NOT NULL CHECK (slot IN ('logo','login')),
  path text NOT NULL,
  url text NOT NULL,
  mime text NOT NULL,
  size_bytes integer NOT NULL,
  alt text NOT NULL DEFAULT '',
  uploaded_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.app_media_assets TO service_role;
ALTER TABLE public.app_media_assets ENABLE ROW LEVEL SECURITY;

CREATE VIEW public.app_config_published AS
  SELECT version, payload, created_at FROM public.app_config_versions ORDER BY version DESC LIMIT 1;
REVOKE ALL ON public.app_config_published FROM anon, authenticated;
GRANT SELECT ON public.app_config_published TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.publish_app_config(p_actor uuid, p_payload jsonb, p_summary jsonb, p_restored_from integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('app_config_publish'));
  SELECT coalesce(max(version),0)+1 INTO v FROM app_config_versions;
  INSERT INTO app_config_versions(version,payload,summary,status,restored_from,author_id)
  VALUES (v,p_payload,coalesce(p_summary,'[]'::jsonb),CASE WHEN p_restored_from IS NULL THEN 'published' ELSE 'rollback' END,p_restored_from,p_actor);
  IF p_restored_from IS NULL THEN DELETE FROM app_config_drafts WHERE user_id = p_actor; END IF;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.publish_app_config(uuid,jsonb,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_app_config(uuid,jsonb,jsonb,integer) TO service_role;