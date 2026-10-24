-- Make the hot-fixed revokes permanent: financial views are never readable by anon; the agent view is service_role only.
revoke all on public.agent_team_financial_impact from anon, authenticated;
revoke all on public.team_financial_impact_public from anon;
grant select on public.team_financial_impact_public to authenticated;

-- F4 System Check helper: reports table privileges and sensitive columns of the financial views.
create or replace function public.financial_privilege_audit()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'anon_select', jsonb_build_object(
      'agent_team_financial_impact', has_table_privilege('anon', 'public.agent_team_financial_impact', 'SELECT'),
      'team_financial_impact_public', has_table_privilege('anon', 'public.team_financial_impact_public', 'SELECT'),
      'team_financials', has_table_privilege('anon', 'public.team_financials', 'SELECT'),
      'block_costs', has_table_privilege('anon', 'public.block_costs', 'SELECT'),
      'financial_impact_runs', has_table_privilege('anon', 'public.financial_impact_runs', 'SELECT'),
      'finance_assumption_history', has_table_privilege('anon', 'public.finance_assumption_history', 'SELECT')
    ),
    'authenticated_select', jsonb_build_object(
      'agent_team_financial_impact', has_table_privilege('authenticated', 'public.agent_team_financial_impact', 'SELECT'),
      'team_financial_impact_public', has_table_privilege('authenticated', 'public.team_financial_impact_public', 'SELECT')
    ),
    'forbidden_columns', coalesce((
      select jsonb_agg(distinct table_name || '.' || column_name)
      from information_schema.columns
      where table_schema = 'public'
        and table_name in ('team_financial_impact_public', 'agent_team_financial_impact')
        and column_name in ('avg_salary', 'annual_turnover', 'absence_days_per_employee', 'revenue_per_employee', 'inputs')
    ), '[]'::jsonb)
  )
$$;

revoke all on function public.financial_privilege_audit() from anon, authenticated;
grant execute on function public.financial_privilege_audit() to service_role;