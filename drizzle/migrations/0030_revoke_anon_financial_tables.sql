-- Same default-privileges trap as the financial views: anon must not read any financial table.
revoke all on public.team_financials from anon;
revoke all on public.block_costs from anon;
revoke all on public.financial_impact_runs from anon;
revoke all on public.finance_assumption_history from anon;