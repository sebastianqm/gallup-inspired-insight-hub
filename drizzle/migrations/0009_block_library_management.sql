ALTER TABLE public.blocks
  ADD COLUMN origin text NOT NULL DEFAULT 'library',
  ADD COLUMN created_by uuid,
  ADD COLUMN updated_by uuid,
  ADD COLUMN updated_at timestamp with time zone NOT NULL DEFAULT now();
COMMENT ON COLUMN public.blocks.origin IS 'library = seed catalog, bulk = CSV import, manual = created in app (HR/dev module or manager builder), ai = proposed by AI; non-library origins start as draft and require HR/developer approval';
GRANT ALL ON public.blocks TO service_role;

CREATE TABLE public.block_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  block_id text NOT NULL REFERENCES public.blocks(block_id),
  actor_id uuid,
  actor_label text NOT NULL,
  action text NOT NULL,
  changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
GRANT SELECT ON public.block_history TO authenticated;
GRANT ALL ON public.block_history TO service_role;
ALTER TABLE public.block_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Library managers read block history"
ON public.block_history FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'developer'::app_role) OR public.has_role(auth.uid(), 'hr'::app_role));