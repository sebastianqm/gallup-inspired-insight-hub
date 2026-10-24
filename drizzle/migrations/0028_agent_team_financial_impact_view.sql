-- Latest financial impact run per team, exposed to the data agent only.
-- Scope: run_readonly_query executes with service rights, so team scoping is the same
-- code-side mechanism the data agent already uses for team_q12_scores: scopeGuard rejects
-- other teams' literals and returned rows with a different team_id are dropped. No salary,
-- turnover, absence or inputs columns are exposed here.
create or replace view public.agent_team_financial_impact as
select
  r.team_id,
  r.followup_wave,
  (r.results->>'grand_mean_change')::numeric as grand_mean_change,
  (r.results->>'ad_pct_change')::numeric as ad_pct_change,
  (r.results->>'total_impact')::numeric as total_impact,
  (r.results->>'implementation_cost')::numeric as implementation_cost,
  (r.results->>'net_impact')::numeric as net_impact,
  (r.results->>'roi')::numeric as roi,
  r.illustrative,
  r.suppressed,
  r.created_at,
  coalesce(
    (select jsonb_agg(jsonb_build_object(
       'block_id', b->>'blockId',
       'impact', (b->>'impact')::numeric,
       'share', (b->>'share')::numeric
     ))
     from jsonb_array_elements(coalesce(r.attribution->'blocks', '[]'::jsonb)) b),
    '[]'::jsonb
  ) as attribution
from public.financial_impact_runs r
where r.created_at = (select max(r2.created_at) from public.financial_impact_runs r2 where r2.team_id = r.team_id);

grant select on public.agent_team_financial_impact to service_role;
-- Deliberately no anon/authenticated grant: the data agent reaches it only through run_readonly_query.

create or replace function public.run_readonly_query(sql text) returns jsonb language plpgsql security definer set search_path = public as $$
declare q text := btrim(sql); low text := lower(btrim(sql)); ref text; result jsonb;
  allowed text[] := array['team_q12_scores','signals','plans','plan_blocks','blocks','events','outcomes','agent_team_financial_impact'];
begin
  if low !~ '^select\s' then raise exception 'Only a single SELECT is allowed'; end if;
  if position(';' in q) > 0 then raise exception 'Semicolons are not allowed'; end if;
  if low ~ '(survey_responses|employees|pg_|information_schema|auth\.|storage\.|\minsert\M|\mupdate\M|\mdelete\M|\mdrop\M|\malter\M|\mcreate\M|\mgrant\M|\mtruncate\M|\mcopy\M|\mset\M)' then raise exception 'Query references a forbidden object or keyword'; end if;
  for ref in select (regexp_matches(low, '(?:from|join)\s+(?:public\.)?([a-z_][a-z0-9_]*)', 'g'))[1] loop
    if not (ref = any(allowed)) then raise exception 'Table % is not in the allowed list', ref; end if;
  end loop;
  set local transaction_read_only = on;
  set local statement_timeout = '3s';
  execute format('select coalesce(jsonb_agg(t), ''[]''::jsonb) from (select * from (%s) q limit 200) t', q) into result;
  return result;
end $$;
revoke all on function public.run_readonly_query(text) from public, anon, authenticated;
grant execute on function public.run_readonly_query(text) to service_role;