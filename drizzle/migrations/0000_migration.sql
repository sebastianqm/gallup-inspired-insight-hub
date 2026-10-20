-- HuddleUp schema. Synthetic demo data. Not Gallup data.
create table public.q12_items (item_id text primary key, short_label text not null, level text not null);
create table public.teams (team_id text primary key, name text not null, manager_name text not null, function text not null, headcount int not null);
create table public.employees (employee_id text primary key, team_id text not null references public.teams, tenure_band text not null, role_level text not null);
create table public.survey_waves (wave_id text primary key, wave_type text not null check (wave_type in ('baseline','pulse_1','pulse_2')), wave_date date not null);
create table public.survey_responses (
  response_id bigserial primary key, employee_id text not null references public.employees, team_id text not null references public.teams, wave_id text not null references public.survey_waves,
  q01 int not null check (q01 between 1 and 5), q02 int not null check (q02 between 1 and 5), q03 int not null check (q03 between 1 and 5), q04 int not null check (q04 between 1 and 5),
  q05 int not null check (q05 between 1 and 5), q06 int not null check (q06 between 1 and 5), q07 int not null check (q07 between 1 and 5), q08 int not null check (q08 between 1 and 5),
  q09 int not null check (q09 between 1 and 5), q10 int not null check (q10 between 1 and 5), q11 int not null check (q11 between 1 and 5), q12 int not null check (q12 between 1 and 5));
create table public.sources (source_id text primary key, citation text not null, url text, summary text, read_in_full boolean not null default false);
create table public.blocks (
  block_id text primary key, version int not null default 1, name text not null, q12_item text not null, engagement_need text, objective text, actor text, instructions text,
  duration_minutes int, cadence text, measurement text, evidence_source_ids text[] not null default '{}', eligibility_rules jsonb not null default '{}', exclusion_rules jsonb not null default '{}',
  risk_notes text, status text not null default 'draft' check (status in ('active','draft')));
create table public.block_edges (from_block_id text not null references public.blocks, to_block_id text not null references public.blocks, primary key (from_block_id, to_block_id));
create table public.signals (signal_id text primary key default gen_random_uuid()::text, team_id text not null references public.teams, metric_id text not null, baseline_value numeric, current_value numeric, delta numeric, segment_definition text, computed_at timestamptz not null default now(), confidence text);
create table public.plans (plan_id text primary key default gen_random_uuid()::text, signal_id text references public.signals, team_id text not null references public.teams, recommender_version text not null default 'rec-v1', status text not null default 'proposed' check (status in ('proposed','accepted','in_progress','completed')), created_at timestamptz not null default now());
create table public.plan_blocks (plan_id text not null references public.plans on delete cascade, position int not null, block_id text not null references public.blocks, decision text not null default 'pending' check (decision in ('pending','accepted','replaced','removed')), replaced_by_block_id text references public.blocks,
  score_relevance numeric, score_evidence numeric, score_effort numeric, score_learned numeric, score_final numeric, primary key (plan_id, position));
create table public.events (event_id bigserial primary key, plan_id text not null references public.plans on delete cascade, block_id text references public.blocks, event_type text not null check (event_type in ('accepted','replaced','removed','started','completed','followup_sent')), created_at timestamptz not null default now(), actor_role text not null);
create table public.outcomes (outcome_id bigserial primary key, plan_id text not null references public.plans on delete cascade, metric_id text not null, baseline numeric, followup numeric, delta numeric, window_days int, comparable_flag boolean not null default true);
create table public.traces (trace_id text primary key default gen_random_uuid()::text, plan_id text, request_type text not null, inputs jsonb not null default '{}', module_calls jsonb not null default '[]', validator_results jsonb not null default '[]', model_version text, created_at timestamptz not null default now());
create table public.chat_messages (id bigserial primary key, session_id text not null, team_id text, role text not null, agent text, content text not null, trace_id text, created_at timestamptz not null default now());

do $$ declare t text; begin
  foreach t in array array['q12_items','teams','employees','survey_waves','survey_responses','sources','blocks','block_edges','signals','plans','plan_blocks','events','outcomes','traces','chat_messages'] loop
    execute format('comment on table public.%I is %L', t, 'Synthetic demo data. Not Gallup data.');
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
  -- front end may read everything except raw responses and employees
  foreach t in array array['q12_items','teams','survey_waves','sources','blocks','block_edges','signals','plans','plan_blocks','events','outcomes','traces','chat_messages'] loop
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('create policy "demo read" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;
grant usage, select on all sequences in schema public to service_role;
revoke all on public.survey_responses, public.employees from anon, authenticated;

-- Privacy-safe aggregate view (owner rights, so raw rows stay hidden)
create view public.team_q12_scores as
with long as (
  select r.team_id, r.wave_id, v.item_id, v.score
  from public.survey_responses r
  cross join lateral (values ('Q01',r.q01),('Q02',r.q02),('Q03',r.q03),('Q04',r.q04),('Q05',r.q05),('Q06',r.q06),('Q07',r.q07),('Q08',r.q08),('Q09',r.q09),('Q10',r.q10),('Q11',r.q11),('Q12',r.q12)) v(item_id, score)
), agg as (
  select team_id, wave_id, item_id, count(*)::int respondents, avg(score) m, avg(case when score >= 4 then 1.0 else 0 end) f from long group by 1,2,3
)
select team_id, wave_id, item_id, respondents,
  case when respondents < 5 then null else round(m, 2) end as mean_score,
  case when respondents < 5 then null else round(f * 100, 1) end as favorable_pct,
  respondents < 5 as suppressed
from agg;
comment on view public.team_q12_scores is 'Synthetic demo data. Not Gallup data.';
grant select on public.team_q12_scores to anon, authenticated, service_role;

-- Read-only query runner for the data agent
create or replace function public.run_readonly_query(sql text) returns jsonb language plpgsql security definer set search_path = public as $$
declare q text := btrim(sql); low text := lower(btrim(sql)); ref text; result jsonb;
  allowed text[] := array['team_q12_scores','signals','plans','plan_blocks','blocks','events','outcomes'];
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

-- Seed: Q12 items
insert into public.q12_items values
('Q01','Knows what is expected','Basic Needs'),('Q02','Has materials and equipment','Basic Needs'),
('Q03','Does what they do best','Individual'),('Q04','Recent recognition','Individual'),('Q05','Someone cares about them','Individual'),('Q06','Someone encourages development','Individual'),
('Q07','Opinions count','Teamwork'),('Q08','Mission feels important','Teamwork'),('Q09','Coworkers committed to quality','Teamwork'),('Q10','Close friend at work','Teamwork'),
('Q11','Talked about progress','Growth'),('Q12','Opportunities to learn and grow','Growth');

-- Sources
insert into public.sources values
('SRC_001','Workhuman and Gallup (2023). Empowering Workplace Culture Through Recognition.','https://www.gallup.com/file/analytics/511436/Gallup-Workhuman-Workplace-Culture-Press-Release.pdf','Employees who receive great recognition are far more likely to be engaged than those who receive poor recognition. This is a survey association, not proof of cause.',false),
('SRC_002','To be added by team',null,'Placeholder source for RAG flow testing.',false),
('SRC_003','To be added by team',null,'Placeholder source for RAG flow testing.',false);

-- Blocks
insert into public.blocks (block_id,name,q12_item,engagement_need,objective,actor,instructions,duration_minutes,cadence,measurement,evidence_source_ids,eligibility_rules,exclusion_rules,risk_notes,status) values
('REC_01','Recognition Preference Pulse','Q04','Recognition','Learn how each person prefers to be recognized.','Manager','Send a short anonymous pulse asking how each person prefers to be recognized (public, private, written, in person). Share the summary with the team.',10,'once','Pulse completion rate.','{}','{"focus_item":"Q04"}','{}','Keep answers anonymous; do not single out individuals.','active'),
('REC_02','Specific Recognition 1:1','Q04','Recognition','Give specific, timely recognition.','Manager','In a 1:1, name a specific recent contribution, explain its impact, and thank the person in their preferred way.',15,'once','Q04 change at follow-up pulse.','{SRC_001}','{"focus_item":"Q04","min_respondents":5}','{}','Avoid generic praise; avoid comparing people.','active'),
('REC_03','Peer Recognition Huddle','Q04','Recognition','Build peer recognition into a team routine.','Team','Open each weekly huddle with two minutes where teammates recognize a specific peer contribution.',20,'weekly for 4 weeks','Q04 change at follow-up pulse.','{}','{"focus_item":"Q04"}','{"team_size_below":4}','Make participation voluntary.','active'),
('FUP_01','Follow-up Pulse','any','Measurement','Measure the focus item after the window.','System','Send a short pulse on the focus item after the action window.',5,'once','Delta on the focus item.','{}','{}','{}','Report only teams with 5 or more respondents.','active'),
('FUP_02','Review and Recalibrate Huddle','any','Measurement','Review results and decide to keep, change, or stop the plan.','Manager and team','Review the follow-up result with the team and record a keep, change, or stop decision.',30,'once','Decision recorded.','{}','{}','{}','Focus on the plan, not on individuals.','active');
insert into public.blocks (block_id,name,q12_item) values
('CLR_01','Expectation Reset 1:1','Q01'),('CLR_02','Priority Clarity Huddle','Q01'),('RES_01','Resource and Barrier Check','Q02'),('RES_02','Barrier Removal Commitment','Q02'),
('STR_01','Strengths-to-Task Mapping','Q03'),('CARE_01','Personal Check-in 1:1','Q05'),('DEV_01','Development Conversation','Q06'),('VOI_01','Team Input Round','Q07'),
('PUR_01','Impact Story Share','Q08'),('QLT_01','Team Working Agreement','Q09'),('QLT_02','Team Debrief','Q09'),('REL_01','Relationship-Building Prompt','Q10'),
('PRG_01','Progress Feedback Conversation','Q11'),('GRO_01','Learning Goal Setting','Q12'),('GRO_02','Stretch Assignment Match','Q12');
insert into public.block_edges values ('REC_01','REC_02'),('REC_01','REC_03'),('REC_02','FUP_01'),('REC_03','FUP_01'),('FUP_01','FUP_02');

-- Teams A..L
insert into public.teams
select 'T_'||l, 'Team '||l, (array['Ana Ruiz','Ben Ortiz','Carla Diaz','Dev Patel','Elena Soto','Frank Lee','Grace Kim','Hugo Silva','Iris Chen','Jon Park','Kara Nunez','Luis Vega'])[i],
  (array['Sales','Operations','Engineering','Customer Success','Finance','Marketing'])[1 + (i-1) % 6],
  case when l = 'L' then 4 when i <= 6 then 11 else 10 end
from unnest(array['A','B','C','D','E','F','G','H','I','J','K','L']) with ordinality u(l, i);

insert into public.employees
select 'E'||lpad((row_number() over (order by t.team_id, g))::text,3,'0'), t.team_id,
  (array['<1y','1-3y','3-5y','5y+'])[1 + (g % 4)], (array['Individual contributor','Individual contributor','Senior','Lead'])[1 + (g % 4)]
from public.teams t cross join lateral generate_series(1, t.headcount) g;

insert into public.survey_waves values ('W0','baseline','2026-03-02'),('W1','pulse_1','2026-04-13'),('W2','pulse_2','2026-05-25');

-- Responses: deterministic pseudo-random spread
select setseed(0.42);
with base as (
  select e.employee_id, e.team_id, w.wave_id, w.wave_type, ascii(right(e.team_id,1)) - 65 as ti
  from public.employees e cross join public.survey_waves w
), mu as (
  select b.*, i.n,
    case
      when i.n = 4 and b.team_id = 'T_A' then case b.wave_type when 'baseline' then 3.1 when 'pulse_1' then 3.35 else 3.65 end
      when i.n = 4 then 3.1
      else 3.75 + ((b.ti * 7 + i.n * 3) % 9 - 4) * 0.06
    end as m
  from base b cross join generate_series(1,12) i(n)
), scored as (
  select employee_id, team_id, wave_id, n, least(5, greatest(1, round(m + (random() - 0.5) * 2.6)))::int s from mu
)
insert into public.survey_responses (employee_id, team_id, wave_id, q01,q02,q03,q04,q05,q06,q07,q08,q09,q10,q11,q12)
select employee_id, team_id, wave_id,
  max(s) filter (where n=1), max(s) filter (where n=2), max(s) filter (where n=3), max(s) filter (where n=4), max(s) filter (where n=5), max(s) filter (where n=6),
  max(s) filter (where n=7), max(s) filter (where n=8), max(s) filter (where n=9), max(s) filter (where n=10), max(s) filter (where n=11), max(s) filter (where n=12)
from scored group by employee_id, team_id, wave_id;

-- Signals, plans and history for Team A (completed) and Team B (not completed)
insert into public.signals (signal_id, team_id, metric_id, baseline_value, current_value, delta, segment_definition, computed_at, confidence)
select 'SIG_'||right(b.team_id,1), b.team_id, 'Q04_favorable_pct', b.favorable_pct, c.favorable_pct, c.favorable_pct - b.favorable_pct, 'Whole team, baseline vs pulse_2', '2026-05-26', 'medium'
from public.team_q12_scores b join public.team_q12_scores c on c.team_id = b.team_id and c.item_id = b.item_id and c.wave_id = 'W2'
where b.wave_id = 'W0' and b.item_id = 'Q04' and b.team_id in ('T_A','T_B');

insert into public.plans values
('PLAN_A1','SIG_A','T_A','rec-v1','completed','2026-03-04'),
('PLAN_B1','SIG_B','T_B','rec-v1','in_progress','2026-03-04');
insert into public.plan_blocks values
('PLAN_A1',1,'REC_02','accepted',null,1,1,0.75,0,0.775),('PLAN_A1',2,'FUP_01','accepted',null,0,0,0.92,0,0.184),
('PLAN_B1',1,'REC_02','accepted',null,1,1,0.75,0,0.775),('PLAN_B1',2,'FUP_01','accepted',null,0,0,0.92,0,0.184);
insert into public.events (plan_id, block_id, event_type, created_at, actor_role) values
('PLAN_A1','REC_02','accepted','2026-03-04','Manager'),('PLAN_A1','FUP_01','accepted','2026-03-04','Manager'),
('PLAN_A1','REC_02','started','2026-03-09','Manager'),('PLAN_A1','REC_02','completed','2026-03-20','Manager'),
('PLAN_A1','FUP_01','followup_sent','2026-05-25','System'),('PLAN_A1','FUP_01','completed','2026-05-26','System'),
('PLAN_B1','REC_02','accepted','2026-03-04','Manager'),('PLAN_B1','FUP_01','accepted','2026-03-04','Manager'),
('PLAN_B1','FUP_01','followup_sent','2026-05-25','System');
insert into public.outcomes (plan_id, metric_id, baseline, followup, delta, window_days, comparable_flag)
select case s.team_id when 'T_A' then 'PLAN_A1' else 'PLAN_B1' end, s.metric_id, s.baseline_value, s.current_value, s.delta, 82, true from public.signals s;
insert into public.traces (trace_id, plan_id, request_type, inputs, module_calls, validator_results, model_version, created_at)
select 'TRC_'||right(p.team_id,1), p.plan_id, 'recommend',
  jsonb_build_object('team_id', p.team_id, 'focus_item', 'Q04', 'signal_id', p.signal_id, 'role', 'Manager'),
  '[{"module":"analyze","output":{"focus_item":"Q04"}},{"module":"eligible","output":["REC_01","REC_02","REC_03","FUP_01"]},{"module":"recommend","output":["REC_02","FUP_01"]}]'::jsonb,
  '[{"name":"schema","pass":true},{"name":"access","pass":true},{"name":"eligibility","pass":true},{"name":"graph","pass":true},{"name":"evidence","pass":true},{"name":"claim","pass":true},{"name":"privacy","pass":true}]'::jsonb,
  'rec-v1 (deterministic)', p.created_at
from public.plans p;