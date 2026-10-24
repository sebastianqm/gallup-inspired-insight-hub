-- Stage 1: financial impact database objects (additive only; no block selection logic touched)

CREATE TABLE public.team_financials (
  team_id text PRIMARY KEY REFERENCES public.teams(team_id),
  avg_salary numeric NOT NULL CHECK (avg_salary > 0),
  annual_turnover numeric NOT NULL CHECK (annual_turnover >= 0 AND annual_turnover <= 1),
  absence_days_per_employee numeric NOT NULL CHECK (absence_days_per_employee >= 0),
  revenue_per_employee numeric NULL,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.team_financials TO authenticated;
GRANT ALL ON public.team_financials TO service_role;
ALTER TABLE public.team_financials ENABLE ROW LEVEL SECURITY;
CREATE POLICY team_financials_select ON public.team_financials FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'hr') OR public.has_role(auth.uid(),'developer'));
CREATE POLICY team_financials_insert ON public.team_financials FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'hr') OR public.has_role(auth.uid(),'developer'));
CREATE POLICY team_financials_update ON public.team_financials FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'hr') OR public.has_role(auth.uid(),'developer'))
  WITH CHECK (public.has_role(auth.uid(),'hr') OR public.has_role(auth.uid(),'developer'));

CREATE TABLE public.finance_assumptions (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  ad_coef numeric NOT NULL DEFAULT 0.34,
  ne_coef numeric NOT NULL DEFAULT 0,
  engaged_cutoff numeric NOT NULL DEFAULT 4.25,
  ad_cutoff numeric NOT NULL DEFAULT 2.75,
  turnover_gap_high numeric NOT NULL DEFAULT 0.21,
  turnover_gap_low numeric NOT NULL DEFAULT 0.51,
  turnover_split numeric NOT NULL DEFAULT 0.40,
  absence_gap numeric NOT NULL DEFAULT 0.78,
  productivity_gap numeric NOT NULL DEFAULT 0.14,
  replacement_multiplier numeric NOT NULL DEFAULT 0.5,
  working_days int NOT NULL DEFAULT 260,
  percentile_gap numeric NOT NULL DEFAULT 75,
  gm_bottom numeric NOT NULL DEFAULT 3.50,
  gm_top numeric NOT NULL DEFAULT 4.30 CHECK (gm_top > gm_bottom),
  include_turnover_absence boolean NOT NULL DEFAULT true,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.finance_assumptions IS 'Sources: Gallup Q12 Meta-Analysis 11th ed. 2024 (turnover gaps 21%/51%, absenteeism gap 78%, productivity gap 14%/18%, profitability 23%); Gallup replacement cost 0.5x-2x salary; the 34% of salary cost for actively disengaged employees is an estimate attributed to Gallup, not from the meta-analysis; gm_bottom and gm_top are placeholders.';
GRANT SELECT ON public.finance_assumptions TO authenticated;
GRANT UPDATE ON public.finance_assumptions TO authenticated;
GRANT ALL ON public.finance_assumptions TO service_role;
ALTER TABLE public.finance_assumptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_assumptions_select ON public.finance_assumptions FOR SELECT TO authenticated USING (true);
CREATE POLICY finance_assumptions_update ON public.finance_assumptions FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'hr') OR public.has_role(auth.uid(),'developer'))
  WITH CHECK (public.has_role(auth.uid(),'hr') OR public.has_role(auth.uid(),'developer'));
INSERT INTO public.finance_assumptions (id) VALUES (true);

CREATE TABLE public.finance_assumption_history (
  id bigserial PRIMARY KEY,
  changed_by uuid,
  before jsonb,
  after jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.finance_assumption_history TO authenticated;
GRANT ALL ON public.finance_assumption_history TO service_role;
ALTER TABLE public.finance_assumption_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_assumption_history_select ON public.finance_assumption_history FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'hr') OR public.has_role(auth.uid(),'developer'));

CREATE OR REPLACE FUNCTION public.log_finance_assumption_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  INSERT INTO public.finance_assumption_history (changed_by, before, after)
  VALUES (auth.uid(), to_jsonb(OLD), to_jsonb(NEW));
  RETURN NEW;
END
$fn$;
CREATE TRIGGER finance_assumptions_history
  AFTER UPDATE ON public.finance_assumptions
  FOR EACH ROW EXECUTE FUNCTION public.log_finance_assumption_change();

ALTER TABLE public.blocks ADD COLUMN IF NOT EXISTS cost_per_team numeric NULL CHECK (cost_per_team IS NULL OR cost_per_team >= 0);

CREATE TABLE public.financial_impact_runs (
  run_id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  team_id text NOT NULL REFERENCES public.teams(team_id),
  baseline_wave text NOT NULL,
  followup_wave text NOT NULL,
  inputs jsonb NOT NULL,
  results jsonb NOT NULL,
  attribution jsonb NOT NULL,
  suppressed boolean NOT NULL DEFAULT false,
  illustrative boolean NOT NULL DEFAULT true,
  trace_id text NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.financial_impact_runs TO authenticated;
GRANT ALL ON public.financial_impact_runs TO service_role;
ALTER TABLE public.financial_impact_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY financial_impact_runs_select ON public.financial_impact_runs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'hr') OR public.has_role(auth.uid(),'developer'));

CREATE VIEW public.team_financial_impact_public
WITH (security_invoker = false) AS
SELECT DISTINCT ON (r.team_id)
  r.team_id,
  r.baseline_wave,
  r.followup_wave,
  (r.results->>'grand_mean_change')::numeric AS grand_mean_change,
  (r.results->>'ad_pct_change')::numeric AS ad_pct_change,
  (r.results->>'total_impact')::numeric AS total_impact,
  (r.results->>'implementation_cost')::numeric AS implementation_cost,
  (r.results->>'net_impact')::numeric AS net_impact,
  (r.results->>'roi')::numeric AS roi,
  r.illustrative,
  r.suppressed,
  r.created_at,
  r.run_id
FROM public.financial_impact_runs r
WHERE public.has_role(auth.uid(),'hr')
   OR public.has_role(auth.uid(),'developer')
   OR (r.team_id = (SELECT p.team_id FROM public.profiles p WHERE p.id = auth.uid())
       AND public.can_use_resource('module:followup'))
ORDER BY r.team_id, r.created_at DESC;
GRANT SELECT ON public.team_financial_impact_public TO authenticated;

CREATE OR REPLACE FUNCTION public.team_engagement_comparison(p_team text, p_base text, p_follow text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_base_date date;
  v_follow_date date;
  v_engaged numeric;
  v_ad numeric;
  v_n integer;
  v_result jsonb;
BEGIN
  SELECT wave_date INTO v_base_date FROM public.survey_waves WHERE wave_id = p_base;
  SELECT wave_date INTO v_follow_date FROM public.survey_waves WHERE wave_id = p_follow;
  IF v_base_date IS NULL OR v_follow_date IS NULL OR v_follow_date <= v_base_date THEN
    RETURN jsonb_build_object('n', 0, 'suppressed', true);
  END IF;
  SELECT engaged_cutoff, ad_cutoff INTO v_engaged, v_ad FROM public.finance_assumptions WHERE id;

  WITH panel AS (
    SELECT e.employee_id
    FROM public.employees e
    WHERE e.team_id = p_team AND NOT e.is_manager
      AND (SELECT count(DISTINCT sa.item_id) FROM public.survey_answers sa
           WHERE sa.employee_id = e.employee_id AND sa.wave_id = p_base) = 12
      AND EXISTS (SELECT 1 FROM public.survey_answers sa
                  WHERE sa.employee_id = e.employee_id AND sa.wave_id = p_follow)
  ),
  scores AS (
    SELECT p.employee_id, i.item_id, b.score AS base_score,
      coalesce((
        SELECT sa.score FROM public.survey_answers sa
        JOIN public.survey_waves w ON w.wave_id = sa.wave_id
        WHERE sa.employee_id = p.employee_id AND sa.item_id = i.item_id
          AND w.wave_date > v_base_date AND w.wave_date <= v_follow_date
        ORDER BY w.wave_date DESC LIMIT 1
      ), b.score) AS follow_score,
      EXISTS (
        SELECT 1 FROM public.survey_answers sa
        JOIN public.survey_waves w ON w.wave_id = sa.wave_id
        WHERE sa.employee_id = p.employee_id AND sa.item_id = i.item_id
          AND w.wave_date > v_base_date AND w.wave_date <= v_follow_date
      ) AS measured
    FROM panel p
    CROSS JOIN (SELECT item_id FROM public.q12_items) i
    JOIN public.survey_answers b
      ON b.employee_id = p.employee_id AND b.wave_id = p_base AND b.item_id = i.item_id
  ),
  emp AS (
    SELECT employee_id, avg(base_score) AS base_mean, avg(follow_score) AS follow_mean
    FROM scores GROUP BY employee_id
  ),
  mix AS (
    SELECT count(*)::integer AS n,
      avg(base_mean) AS base_gm, avg(follow_mean) AS follow_gm,
      avg(CASE WHEN base_mean >= v_engaged THEN 1.0 ELSE 0.0 END) AS base_eng,
      avg(CASE WHEN base_mean <= v_ad THEN 1.0 ELSE 0.0 END) AS base_ad,
      avg(CASE WHEN follow_mean >= v_engaged THEN 1.0 ELSE 0.0 END) AS follow_eng,
      avg(CASE WHEN follow_mean <= v_ad THEN 1.0 ELSE 0.0 END) AS follow_ad
    FROM emp
  ),
  item_means AS (
    SELECT item_id, avg(base_score) AS base, avg(follow_score) AS follow, bool_or(measured) AS measured
    FROM scores GROUP BY item_id
  )
  SELECT jsonb_build_object(
    'n', m.n,
    'suppressed', false,
    'measured_items', coalesce((SELECT jsonb_agg(item_id ORDER BY item_id) FROM item_means WHERE measured), '[]'::jsonb),
    'carried_items', coalesce((SELECT jsonb_agg(item_id ORDER BY item_id) FROM item_means WHERE NOT measured), '[]'::jsonb),
    'base', jsonb_build_object(
      'grand_mean', m.base_gm,
      'pct_engaged', m.base_eng,
      'pct_not_engaged', 1 - m.base_eng - m.base_ad,
      'pct_actively_disengaged', m.base_ad),
    'follow', jsonb_build_object(
      'grand_mean', m.follow_gm,
      'pct_engaged', m.follow_eng,
      'pct_not_engaged', 1 - m.follow_eng - m.follow_ad,
      'pct_actively_disengaged', m.follow_ad),
    'items', coalesce((SELECT jsonb_object_agg(item_id, jsonb_build_object('base', base, 'follow', follow)) FROM item_means), '{}'::jsonb)
  ) INTO v_result
  FROM mix m;

  v_n := coalesce((v_result->>'n')::integer, 0);
  IF v_n < 5 THEN
    RETURN jsonb_build_object('n', v_n, 'suppressed', true);
  END IF;
  RETURN v_result;
END
$fn$;
REVOKE ALL ON FUNCTION public.team_engagement_comparison(text, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.team_engagement_comparison(text, text, text) TO service_role;