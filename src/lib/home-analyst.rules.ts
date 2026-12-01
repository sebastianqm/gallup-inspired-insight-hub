import * as tf from './timeframe.rules';
import { PYRAMID, pyramidPriority } from './pyramid.rules';

export type Intent = 'plan' | 'item' | 'compare' | 'strengths' | 'priority' | 'movers' | 'fallback';
export type Item = { id: string; name: string };
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function detectIntent(question: string, items: Item[]): { intent: Intent; item: string | null } {
  const q = normalize(question);
  const match = /\bq0?([1-9]|1[0-2])\b/i.exec(q);
  const item = match ? `Q${String(Number(match[1])).padStart(2, '0')}` : items.find(i => q.includes(normalize(i.name)))?.id ?? null;
  if (/\b(plan|working|pulse|pulses|funciona|funcionando|pulso|pulsos)\b/.test(q)) return { intent: 'plan', item };
  if (/\b(compare|comparison|benchmark|company|other teams|vs|comparar|compara|comparacion|comparamos|empresa)\b/.test(q)) return { intent: 'compare', item };
  if (/\b(strength|strengths|best|protect|fortaleza|fortalezas|mejor|mejores)\b/.test(q)) return { intent: 'strengths', item };
  if (/\b(start|first|focus|priority|empezar|empezamos|primero|prioridad|enfocar)\b/.test(q)) return { intent: 'priority', item };
  if (item) return { intent: 'item', item };
  if (/\b(change|changed|changes|drop|dropped|fell|rise|why|trend|cambio|cambios|bajo|bajaron|subio|cayo|cayeron|tendencia|por que)\b/.test(q)) return { intent: 'movers', item };
  return { intent: 'fallback', item: null };
}
export type Action = { label: string; kind: 'select' | 'focus' | 'choose' | 'gaps' | 'shape' | 'benchmark' | 'question'; item?: string; benchmark?: tf.BenchKey; question?: string };
export type Bar = { label: string; value: number };
export type Answer = { intent: Intent; title: string; sentences: string[]; note: string; bars: Bar[]; scale: 'signed' | 'score'; chartLabel: string; actions: Action[]; sql: string; respondents: number | null; early: boolean; waveIds: string[]; facts: { up: number | null; down: number | null; below: number | null; item: string | null; change: number | null; gap: number | null; next: string | null; approved: string[] } };
export type AnalystInput = { question: string; items: Item[]; rows: tf.ScoreRow[]; teamId: string; waves: tf.WaveRow[]; view: tf.Window; cmp: tf.CompareWindow; bench: tf.BenchOption; focus: string | null; blocks: { q12_item: string; title: string }[]; plan: { number: number; focus: string } | null };
const num = (v: number | null) => v == null ? 'not available' : v.toFixed(2);
const sign = (v: number | null) => v == null ? 'not available' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
const avg = (values: number[]) => values.length ? values.reduce((a,b) => a+b,0)/values.length : null;
const sqlString = (s: string) => `'${s.replace(/'/g, "''")}'`;
export function buildAnswer(input: AnalystInput): Answer {
  const { question, items, rows, teamId, waves, view, cmp, bench, plan } = input;
  const detected = detectIntent(question, items);
  const name = (id: string) => items.find(i => i.id === id)?.name ?? id;
  const metrics = tf.ITEM_IDS.map(id => {
    const value = tf.itemValue(rows, [teamId], id, view.ids);
    const benchmark = bench.key !== 'off' ? tf.itemValue(rows, bench.teamIds, id, view.ids) : null;
    return { id, value, change: cmp.available ? tf.itemChange(rows, teamId, id, view.ids, cmp.ids) : null, gap: value != null && benchmark != null ? value-benchmark : null, benchmark };
  });
  const valid = metrics.filter((m): m is typeof m & { value: number } => m.value != null);
  const priority = pyramidPriority(valid.map(m => ({ id: m.id, team: m.value, company: m.benchmark })));
  const changes = metrics.filter((m): m is typeof m & { change: number } => m.change != null).sort((a,b) => a.change-b.change || a.id.localeCompare(b.id));
  const drop = changes.find(m => m.change <= -tf.CHANGE_STEP + 1e-9), rise = [...changes].reverse().find(m => m.change >= tf.CHANGE_STEP - 1e-9);
  const strongest = [...valid].sort((a,b) => b.value-a.value || a.id.localeCompare(b.id));
  const select = (id: string): Action => ({ label: `Show ${id} on the chart`, kind: 'select', item: id });
  const other: tf.BenchKey = bench.key === 'function' ? 'company' : 'function';
  let answer: Answer = { intent: detected.intent, title: 'That one needs the full analyst. I opened the chat for you.', sentences: [], note: '', bars: [], scale: 'signed', chartLabel: 'Change in score', actions: [], sql: '', respondents: null, early: false, waveIds: [...view.ids, ...cmp.ids], facts: { up:null, down:null, below:null, item:null, change:null, gap:null, next:null, approved:[] } };
  if (!valid.length && detected.intent !== 'fallback') return { ...answer, intent: detected.intent, title: 'No reportable results for these surveys.', note: 'Team results need at least 5 respondents. No missing values are treated as zero.' };
  switch (detected.intent) {
    case 'item': {
      const id = detected.item ?? input.focus ?? priority?.item;
      const m = metrics.find(x => x.id === id);
      if (!m || !id) break;
      const level = PYRAMID.find(l => (l.ids as readonly string[]).includes(id));
      answer = { ...answer, facts: { ...answer.facts, item:id, change:m.change, gap:m.gap, approved:input.blocks.filter(b => b.q12_item === id).map(b => b.title) }, title: `${id} ${name(id)} averages ${num(m.value)} / 5.`, sentences: [`Change is ${sign(m.change)} vs ${cmp.label}; gap to ${bench.key === 'off' ? 'benchmark off' : bench.label} is ${sign(m.gap)}.`, `${level?.name ?? ''} in the pyramid. ${priority?.item === id ? 'Gallup order puts this area first.' : `Gallup order puts ${priority?.item ?? 'no item'} first, not this area.`}`], bars: [{ label: 'Your team', value: m.value }, { label: bench.label, value: m.benchmark }].filter((b): b is Bar => b.value != null), scale: 'score', chartLabel: 'Average score · 1 to 5', note: `Approved activities: ${input.blocks.filter(b => b.q12_item === id).map(b => b.title).join('; ') || 'none available'}. Scores show what changed, not why.`, actions: [select(id), { label: `Make ${id} my focus`, kind: 'focus', item: id }] };
      break;
    }
    case 'movers': {
      const moves = cmp.available ? tf.itemsImproving(rows, teamId, view.ids, cmp.ids) : null;
      const chosen = [...new Map([...changes.slice(0,3), ...changes.slice(-3)].map(m => [m.id,m])).values()];
      answer = { ...answer, facts: { ...answer.facts, up:moves?.up ?? null, down:moves?.down ?? null }, title: moves ? `${moves.up} items improving; ${moves.down} going down.` : 'There is not enough history to compare these surveys.', sentences: changes.length ? [`${rise ? `Largest rise: ${rise.id} ${name(rise.id)}, ${sign(rise.change)}.` : 'No item rose by 0.02 or more.'} ${drop ? `Largest drop: ${drop.id} ${name(drop.id)}, ${sign(drop.change)}.` : 'No item fell by 0.02 or more.'}`, `Changes compare ${view.label} with ${cmp.label}.`] : [cmp.reason ?? 'No comparison available.'], bars: chosen.map(m => ({ label: `${m.id} ${name(m.id)}`, value: m.change })), note: 'A change of 0.02 or more counts as improving; -0.02 or less counts as going down. These surveys do not establish causes.', actions: drop ? [select(drop.id), { label: `Why is ${drop.id} down?`, kind: 'question', question: `Why is ${drop.id} down?` }] : [] };
      break;
    }
    case 'compare': {
      const gaps = metrics.filter((m): m is typeof m & { gap: number } => m.gap != null).sort((a,b) => a.gap-b.gap || a.id.localeCompare(b.id));
      const low = gaps[0], best = strongest[0];
      answer = { ...answer, facts: { ...answer.facts, below:bench.key === 'off' ? null : tf.itemsBelowBenchmark(rows,teamId,bench.teamIds,view.ids) }, title: bench.key === 'off' ? 'The benchmark is off.' : `${tf.itemsBelowBenchmark(rows,teamId,bench.teamIds,view.ids)} items are below ${bench.label}.`, sentences: bench.key === 'off' ? ['Choose a benchmark to compare the same surveys.'] : [`Largest gap: ${low?.id ?? 'not available'} ${low ? name(low.id) : ''}, ${sign(low?.gap ?? null)}.`, `Strongest item: ${best?.id ?? 'not available'} ${best ? name(best.id) : ''}, ${num(best?.value ?? null)} / 5.`], bars: bench.key === 'off' ? [] : PYRAMID.flatMap(l => { const g = metrics.filter(m => (l.ids as readonly string[]).includes(m.id)).map(m => m.gap).filter((v): v is number => v != null); const value = g.length === l.ids.length ? avg(g) : null; return value == null ? [] : [{ label: l.name, value }]; }), chartLabel: 'Gap to benchmark · score points', note: 'Below benchmark means a gap of -0.05 or less. Only reportable team aggregates are compared.', actions: [{ label: 'Show the gaps', kind: 'gaps' }, { label: `Switch to ${other === 'company' ? 'Company overall' : 'same function'}`, kind: 'benchmark', benchmark: other }] };
      break;
    }
    case 'strengths': {
      const top = strongest.slice(0,3);
      answer = { ...answer, title: 'These are your three strongest areas.', sentences: [top.map(m => `${m.id} ${name(m.id)}: ${num(m.value)} / 5`).join('. ') + '.', `Averages use ${view.label}. Keep these strengths visible while you work on your focus.`], bars: top.map(m => ({ label: `${m.id} ${name(m.id)}`, value: m.value })), scale: 'score', chartLabel: 'Average score · 1 to 5', note: 'Highest scores are strengths, not proof of a particular cause.', actions: top[0] ? [{ label: `Show ${top[0].id} shape`, kind: 'shape', item: top[0].id }] : [] };
      break;
    }
    case 'priority': {
      if (!priority) break;
      const pool = valid.filter(m => priority.reason === 'all_twelve' || Number(m.id.slice(1)) <= 6).sort((a,b) => a.value-b.value || a.id.localeCompare(b.id));
      answer = { ...answer, facts: { ...answer.facts, item:priority.item, next:priority.next }, title: `${priority.item} ${name(priority.item)} is where to start.`, sentences: [priority.reason === 'lower_half_first' ? 'Gallup order looks at Q01 to Q06 first and picks the lowest score; ties go to the lower item number.' : 'All first six items are at least 4.0. Gallup order now picks the lowest of all 12.', priority.next ? `Next in line: ${priority.next} ${name(priority.next)}.` : 'There is no next reportable item.'], bars: pool.map(m => ({ label: `${m.id} ${name(m.id)}`, value: m.value })), scale: 'score', chartLabel: 'Gallup priority pool · lowest first · 1 to 5', note: 'This is a suggestion. You decide which area to work on.', actions: [{ label: `Keep ${priority.item} as my focus`, kind: 'focus', item: priority.item }, { label: 'Choose another area', kind: 'choose' }] };
      break;
    }
    case 'plan': {
      if (!plan) { answer = { ...answer, title: 'There is no running plan to measure yet.', sentences: ['Choose your focus and build a plan when you are ready.'], note: 'No plan outcome is inferred from general survey changes.', actions: [{ label: 'Choose another area', kind: 'choose' }] }; break; }
      const ids = tf.itemSurveys(rows,teamId,plan.focus,waves).filter(id => ['W0','W1','W2'].includes(id));
      const baseline = tf.itemValue(rows,[teamId],plan.focus,['W0']);
      const latest = ids.at(-1);
      const value = latest ? tf.itemValue(rows,[teamId],plan.focus,[latest]) : null;
      const benchmark = bench.key === 'off' ? null : tf.itemValue(rows,bench.teamIds,plan.focus,['W0']);
      answer = { ...answer, facts: { ...answer.facts, item:plan.focus, change:value != null && baseline != null ? value-baseline : null }, title: `Plan #${plan.number}: ${plan.focus} ${name(plan.focus)}.`, sentences: [`Baseline ${num(baseline)}; latest observation ${num(value)} / 5; change since baseline ${sign(value != null && baseline != null ? value-baseline : null)}.`, `Benchmark at baseline: ${num(benchmark)}${bench.key !== 'off' ? ` (${bench.label})` : ' (benchmark off)'}. Observations: ${tf.windowLabel(ids,waves)}; each bar is one survey, not the Home window average.`], bars: ids.flatMap(id => { const v = tf.itemValue(rows,[teamId],plan.focus,[id]); return v == null ? [] : [{ label: `${id === 'W0' ? 'Baseline' : id === 'W1' ? 'Pulse 1' : 'Pulse 2'} · ${tf.windowLabel([id],waves)}`, value:v }]; }), scale: 'score', chartLabel: 'Baseline and each pulse · 1 to 5', note: 'Association, not proof. The follow-up pulse after the last step gives the measured result. Historical pulses may predate this plan; they are not attributed to it.', actions: [{ label:'Show the pulses', kind:'select', item:plan.focus }, { label:`Tell me more about ${plan.focus}`, kind:'question', question:`Tell me more about ${plan.focus}` }], early: ids.filter(id => id !== 'W0').length <= 2, waveIds: ids };
      break;
    }
  }
  const ids = [...new Set(answer.waveIds)];
  const teamIds = [...new Set([teamId,...(bench.key === 'off' ? [] : bench.teamIds)])];
  const sourceItems = detected.intent === 'item' && detected.item ? [detected.item] : detected.intent === 'plan' && plan ? [plan.focus] : tf.ITEM_IDS;
  const list = (values: string[]) => values.length ? values.map(sqlString).join(', ') : 'NULL';
  const periods = answer.intent === 'plan' ? 'SELECT *, wave_id AS period FROM per_wave' : `SELECT *, 'view' AS period FROM per_wave WHERE wave_id IN (${list(view.ids)})\n  UNION ALL\n  SELECT *, 'compare' AS period FROM per_wave WHERE wave_id IN (${list(cmp.ids)})`;
  answer.sql = `-- Equivalent calculation; not executed by an agent.
WITH source AS (
  SELECT team_id, item_id, wave_id, mean_score, respondents
  FROM public.team_q12_scores
  WHERE team_id IN (${list(teamIds)})
    AND item_id IN (${list(sourceItems)})
    AND wave_id IN (${list(ids)})
    AND suppressed IS NOT TRUE AND mean_score IS NOT NULL
), per_wave AS (
  SELECT item_id, wave_id,
    AVG(mean_score) FILTER (WHERE team_id = ${sqlString(teamId)}) AS team_value,
    AVG(mean_score) FILTER (WHERE team_id IN (${list(bench.key === 'off' ? [] : bench.teamIds)})) AS benchmark_value,
    MIN(respondents) FILTER (WHERE team_id = ${sqlString(teamId)}) AS respondents
  FROM source GROUP BY item_id, wave_id
), periods AS (
  ${periods}
)
SELECT item_id, period,
  AVG(team_value) AS team_value, AVG(benchmark_value) AS benchmark_value,
  MIN(respondents) AS respondents
FROM periods GROUP BY item_id, period ORDER BY item_id, period;
-- Change = view - compare; gap = view - benchmark.
-- Level gaps = average item gaps; engagement = average of all 12 items.`;
  const respondents = rows.filter(r => r.team_id === teamId && ids.includes(r.wave_id) && !r.suppressed && r.mean_score != null && r.respondents != null).map(r => r.respondents ?? 0);
  answer.respondents = respondents.length ? Math.min(...respondents) : null;
  return answer;
}
