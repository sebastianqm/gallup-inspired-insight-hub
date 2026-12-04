ALTER TABLE public.finance_assumptions
  ADD COLUMN ai_cost_per_team_month numeric NOT NULL DEFAULT 20 CHECK (ai_cost_per_team_month >= 0);

ALTER TABLE public.finance_assumptions
  ALTER COLUMN replacement_multiplier SET DEFAULT 0.40;

COMMENT ON COLUMN public.finance_assumptions.ai_cost_per_team_month IS 'AI budget per team per month. Heavy daily use costs about $2.70 a month at GPT-5 mini list prices.';
COMMENT ON COLUMN public.finance_assumptions.replacement_multiplier IS 'Gallup: replacing a frontline employee costs about 40% of annual pay.';

UPDATE public.finance_assumptions
SET replacement_multiplier = 0.40,
    updated_at = now()
WHERE id = true;

CREATE OR REPLACE VIEW public.team_financial_impact_public AS
SELECT DISTINCT ON (team_id)
  team_id,
  baseline_wave,
  followup_wave,
  ((results ->> 'grand_mean_change'))::numeric AS grand_mean_change,
  ((results ->> 'ad_pct_change'))::numeric AS ad_pct_change,
  ((results ->> 'total_impact'))::numeric AS total_impact,
  ((results ->> 'implementation_cost'))::numeric AS implementation_cost,
  ((results ->> 'net_impact'))::numeric AS net_impact,
  ((results ->> 'roi'))::numeric AS roi,
  illustrative,
  suppressed,
  created_at,
  run_id,
  ((results ->> 'n'))::integer AS n,
  (results -> 'measured_items') AS measured_items,
  (results -> 'carried_items') AS carried_items,
  (results -> 'block_observations') AS block_observations,
  CASE
    WHEN results ? 'potential_turnover_savings' AND results ? 'potential_absence_savings'
    THEN ((results ->> 'potential_turnover_savings')::numeric + (results ->> 'potential_absence_savings')::numeric)
    ELSE NULL
  END AS potential_impact
FROM financial_impact_runs r
WHERE (has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'developer'::app_role) OR ((team_id = (SELECT p.team_id FROM public.profiles p WHERE (p.id = auth.uid()))) AND can_use_resource('module:followup'::text)))
ORDER BY team_id, created_at DESC;

REVOKE ALL ON public.team_financial_impact_public FROM anon;
GRANT SELECT ON public.team_financial_impact_public TO authenticated;