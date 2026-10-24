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
  select b."blockId", bl.name, b.impact, b.share, false
  from latest l,
       lateral jsonb_to_recordset(l.attribution -> 'blocks') as b("blockId" text, impact numeric, share numeric)
       left join public.blocks bl on bl.block_id = b."blockId"
  union all
  select null::text, null::text, (l.attribution ->> 'unattributed')::numeric, null::numeric, true
  from latest l
  where l.attribution ? 'unattributed'
$$;

revoke all on function public.my_team_financial_attribution() from public, anon;
grant execute on function public.my_team_financial_attribution() to authenticated;