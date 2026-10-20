-- Switch to the team's Harbor & Pine demo dataset (additive). Synthetic demo data. Not Gallup data.
truncate public.chat_messages, public.traces, public.outcomes, public.events, public.plan_blocks, public.plans, public.signals, public.survey_responses, public.employees, public.teams, public.survey_waves restart identity cascade;
comment on table public.survey_responses is 'DEPRECATED: replaced by survey_answers (long format, one row per item).';

alter table public.teams add column department text, add column location text, add column manager_id text, add column company text;
alter table public.employees add column role text, add column is_manager boolean not null default false, add column age_band text, add column hire_date date, add column work_mode text, add column employment_type text, add column manager_id text;

create table public.survey_answers (
  response_id text primary key, employee_id text not null references public.employees, team_id text not null references public.teams,
  wave_id text not null references public.survey_waves, survey_date date not null, item_id text not null references public.q12_items, score int not null check (score between 1 and 5));
comment on table public.survey_answers is 'Synthetic demo data. Not Gallup data.';
grant all on public.survey_answers to service_role;
alter table public.survey_answers enable row level security;
revoke all on public.survey_answers from anon, authenticated;

-- Team results use team members only: a manager's own answers are not counted in the team they lead.
create or replace view public.team_q12_scores as
with agg as (
  select r.team_id, r.wave_id, r.item_id, count(*)::int respondents, avg(r.score) m, avg(case when r.score >= 4 then 1.0 else 0 end) f
  from public.survey_answers r join public.employees e on e.employee_id = r.employee_id
  where not e.is_manager group by 1,2,3
)
select team_id, wave_id, item_id, respondents,
  case when respondents < 5 then null else round(m, 2) end as mean_score,
  case when respondents < 5 then null else round(f * 100, 1) end as favorable_pct,
  respondents < 5 as suppressed
from agg;

alter table public.signals add column company_value numeric, add column respondents int, add column note text, alter column metric_id drop not null;
alter table public.plans add column focus_item text, add column block_sequence text, add column decision text, add column decided_by text;
alter table public.plans drop constraint plans_status_check;
alter table public.plans add constraint plans_status_check check (status in ('proposed','accepted','in_progress','completed','removed'));
alter table public.events add column event_code text, add column step int, add column event_date date;
alter table public.events drop constraint events_event_type_check;
alter table public.events add constraint events_event_type_check check (event_type in ('accepted','replaced','removed','started','completed','not_completed','followup_sent'));
alter table public.outcomes alter column plan_id drop not null;
alter table public.outcomes add column outcome_code text, add column team_id text references public.teams, add column window_label text, add column n_baseline int, add column n_followup int;
alter table public.blocks add column q12_level text, add column version_label text;
alter table public.blocks drop constraint blocks_status_check;
alter table public.blocks add constraint blocks_status_check check (status in ('active','draft','candidate'));

insert into public.survey_waves values ('W0','baseline','2026-02-02'),('W1','pulse_1','2026-03-30'),('W2','pulse_2','2026-05-11');

update public.blocks b set name = v.name, q12_level = v.lvl, actor = v.actor, version_label = '0.1',
  duration_minutes = v.mins, status = case when b.status = 'active' then 'active' else 'candidate' end
from (values
 ('CLR_01','Expectation Reset 1:1','Basic Needs','Manager',20),('CLR_02','Priority Clarity Huddle','Basic Needs','Manager + team',15),
 ('RES_01','Resource and Barrier Check','Basic Needs','Manager + team',15),('RES_02','Barrier Removal Commitment','Basic Needs','Manager',null),
 ('STR_01','Strengths-to-Task Mapping','Individual','Manager',30),('REC_01','Recognition Preference Pulse','Individual','Employee',2),
 ('REC_02','Specific Recognition 1:1','Individual','Manager',15),('REC_03','Peer Recognition Huddle','Individual','Team',10),
 ('CARE_01','Personal Check-in 1:1','Individual','Manager',15),('DEV_01','Development Conversation','Individual','Manager',30),
 ('VOI_01','Team Input Round','Teamwork','Manager + team',20),('PUR_01','Impact Story Share','Teamwork','Manager',10),
 ('QLT_01','Team Working Agreement','Teamwork','Team',45),('QLT_02','Team Debrief','Teamwork','Team',20),
 ('REL_01','Relationship-Building Prompt','Teamwork','Team',10),('PRG_01','Progress Feedback Conversation','Growth','Manager',20),
 ('GRO_01','Learning Goal Setting','Growth','Employee + manager',20),('GRO_02','Stretch Assignment Match','Growth','Manager',30),
 ('FUP_01','Follow-up Pulse','Follow-up','Employee',2),('FUP_02','Review and Recalibrate Huddle','Follow-up','Manager + team',10)
) v(id,name,lvl,actor,mins) where b.block_id = v.id;
update public.blocks set cadence = '1 week' where block_id = 'RES_02';