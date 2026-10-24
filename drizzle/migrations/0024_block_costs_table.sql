-- Block costs move to their own table so protect_top_performers never blocks cost edits on top-15 blocks.
-- The old column holds no data and no app code reads or writes it; it stays in place, marked deprecated.
COMMENT ON COLUMN public.blocks.cost_per_team IS 'DEPRECATED: replaced by public.block_costs (costs live outside blocks so top-15 protection is not affected)';

CREATE TABLE public.block_costs (
  block_id text PRIMARY KEY REFERENCES public.blocks(block_id) ON DELETE CASCADE,
  cost_per_team numeric NULL CHECK (cost_per_team IS NULL OR cost_per_team >= 0),
  note text NULL,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.block_costs IS 'Synthetic demo costs per team per cycle (manager time and materials). Kept outside blocks so the top 15 protection is not affected.';

GRANT SELECT, INSERT, UPDATE ON public.block_costs TO authenticated;
GRANT ALL ON public.block_costs TO service_role;

ALTER TABLE public.block_costs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "HR and Dev can read block costs"
  ON public.block_costs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'hr') OR public.has_role(auth.uid(), 'developer'));

CREATE POLICY "HR and Dev can insert block costs"
  ON public.block_costs FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'hr') OR public.has_role(auth.uid(), 'developer'));

CREATE POLICY "HR and Dev can update block costs"
  ON public.block_costs FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'hr') OR public.has_role(auth.uid(), 'developer'))
  WITH CHECK (public.has_role(auth.uid(), 'hr') OR public.has_role(auth.uid(), 'developer'));