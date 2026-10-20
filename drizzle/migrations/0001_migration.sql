-- Pin Q04 for the two contrast teams so the story is exact. Synthetic demo data. Not Gallup data.
with r as (
  select response_id, team_id, wave_id, row_number() over (partition by team_id, wave_id order by employee_id) rn
  from public.survey_responses where team_id in ('T_A','T_B')
)
update public.survey_responses s set q04 = case
  when r.team_id = 'T_B' then (array[4,4,4,5,3,3,3,2,3,2,3])[r.rn]
  when r.wave_id = 'W0' then (array[4,4,5,3,3,3,2,3,3,2,3])[r.rn]
  when r.wave_id = 'W1' then (array[4,4,5,4,3,3,2,3,3,2,3])[r.rn]
  else (array[4,4,5,5,3,3,3,3,3,3,3])[r.rn] end
from r where r.response_id = s.response_id;

update public.signals s set baseline_value = b.favorable_pct, current_value = c.favorable_pct, delta = c.favorable_pct - b.favorable_pct
from public.team_q12_scores b, public.team_q12_scores c
where b.team_id = s.team_id and b.item_id = 'Q04' and b.wave_id = 'W0' and c.team_id = s.team_id and c.item_id = 'Q04' and c.wave_id = 'W2';
update public.outcomes o set baseline = s.baseline_value, followup = s.current_value, delta = s.delta
from public.plans p join public.signals s on s.signal_id = p.signal_id where p.plan_id = o.plan_id;