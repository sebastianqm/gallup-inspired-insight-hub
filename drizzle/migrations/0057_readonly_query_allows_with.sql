-- Allow read-only CTE queries (WITH ... SELECT). CTE names are allowed as table references; every other guard is unchanged.
create or replace function public.run_readonly_query(sql text) returns jsonb language plpgsql security definer set search_path = public as $$
declare q text := btrim(sql); low text := lower(btrim(sql)); ref text; result jsonb; ctes text[];
  allowed text[] := array['team_q12_scores','signals','plans','plan_blocks','blocks','events','outcomes','agent_team_financial_impact'];
begin
  if low !~ '^(select|with)\s' then raise exception 'Only a single SELECT is allowed'; end if;
  if position(';' in q) > 0 then raise exception 'Semicolons are not allowed'; end if;
  if low ~ '(survey_responses|employees|pg_|information_schema|auth\.|storage\.|\minsert\M|\mupdate\M|\mdelete\M|\mdrop\M|\malter\M|\mcreate\M|\mgrant\M|\mtruncate\M|\mcopy\M|\mset\M|\mrecursive\M)' then raise exception 'Query references a forbidden object or keyword'; end if;
  select coalesce(array_agg(m[1]), '{}') into ctes from regexp_matches(low, '(?:^with|,)\s*([a-z_][a-z0-9_]*)\s+as\s*\(', 'g') m;
  for ref in select (regexp_matches(low, '(?:from|join)\s+(?:public\.)?([a-z_][a-z0-9_]*)', 'g'))[1] loop
    if not (ref = any(allowed) or ref = any(ctes)) or ref = any(array['survey_responses','employees']) then raise exception 'Table % is not in the allowed list', ref; end if;
  end loop;
  set local transaction_read_only = on;
  set local statement_timeout = '3s';
  execute format('select coalesce(jsonb_agg(t), ''[]''::jsonb) from (select * from (%s) q limit 200) t', q) into result;
  return result;
end $$;
revoke all on function public.run_readonly_query(text) from public, anon, authenticated;
grant execute on function public.run_readonly_query(text) to service_role;
