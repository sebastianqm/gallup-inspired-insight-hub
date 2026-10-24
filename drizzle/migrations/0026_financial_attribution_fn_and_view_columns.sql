create or replace function public.my_team_financial_attribution()
returns table(block_id text, block_name text, impact numeric, share numeric, is_unattributed boolean)
language sql
stable
security definer
set search_path = public
as $$
  with latest as (
    select r.attribution
    from public.financial_impact_runs r
    where r.team_id = (select p.team_id from public.profiles p where p.id = auth.uid())
      and public.can_use_resource('module:followup')
    order by r.created_at desc
    limit 1
  )
  select b.bid, bl.name, b.impact, b.share, false
  from latest l,
       lateral jsonb_to_recordset(l.attribution -> 'blocks') as b(bid text, impact numeric, share numeric)
       left join public.blocks bl on bl.block_id = b.bid
  union all
  select null::text, null::text, (l.attribution ->> 'unattributed')::numeric, null::numeric, true
  from latest l
  where l.attribution ? 'unattributed'
$$;

revoke all on function public.my_team_financial_attribution() from public, anon;
grant execute on function public.my_team_financial_attribution() to authenticated;

comment on function public.my_team_financial_attribution() is 'Manager-safe attribution for the caller own team latest financial run. Never returns salary, turnover, absence or run inputs.';

create or replace view public.team_financial_impact_public as
select distinct on (team_id)
  team_id,
  baseline_wave,
  followup_wave,
  ((results ->> 'grand_mean_change'))::numeric as grand_mean_change,
  ((results ->> 'ad_pct_change'))::numeric as ad_pct_change,
  ((results ->> 'total_impact'))::numeric as total_impact,
  ((results ->> 'implementation_cost'))::numeric as implementation_cost,
  ((results ->> 'net_impact'))::numeric as net_impact,
  ((results ->> 'roi'))::numeric as roi,
  illustrative,
  suppressed,
  created_at,
  run_id,
  ((results ->> 'n'))::integer as n,
  (results -> 'measured_items') as measured_items,
  (results -> 'carried_items') as carried_items,
  (results -> 'block_observations') as block_observations
from financial_impact_runs r
where (has_role(auth.uid(), 'hr'::app_role) or has_role(auth.uid(), 'developer'::app_role) or ((team_id = (select p.team_id from public.profiles p where (p.id = auth.uid()))) and can_use_resource('module:followup'::text)))
order by team_id, created_at desc;