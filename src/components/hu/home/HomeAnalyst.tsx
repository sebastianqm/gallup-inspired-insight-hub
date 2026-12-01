import { useState, type RefObject } from 'react';
import { ArrowRight, ChevronDown, Send } from 'lucide-react';
import { AnalystPortrait, useAnalyst } from '../AnalystPortrait';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Hint } from '../Hint';
import { itemChange } from '@/lib/timeframe.rules';
import { useHomeFilters } from './HomeFilters';
import { type HomeData } from './HomeFocus';
import { availableBlock } from '@/lib/maturity.rules';
import { planNumber } from '@/lib/utils';
import { buildAnswer, detectIntent, type Action, type Answer } from '@/lib/home-analyst.rules';

export function scrollHome(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
}
function AnswerChart({ answer }: { answer: Answer }) {
  const signed = answer.scale === 'signed';
  const max = Math.max(0.05, ...answer.bars.map(b => Math.abs(b.value)));
  const x = (v: number) => signed ? 230 + v / max * 195 : 35 + (v - 1) / 4 * 390;
  const zero = signed ? 230 : 35;
  return <div className="mt-4 min-w-0" aria-label={answer.chartLabel}>
    <p className="mb-3 text-xs font-bold text-muted-foreground">{answer.chartLabel}</p>
    <div className="flex justify-between ml-[34%] mr-14 text-[10px] text-muted-foreground">{(signed ? [-max, 0, max] : [1, 3, 5]).map(v => <span key={v}>{signed ? `${v > 0 ? '+' : ''}${v.toFixed(2)}` : v}</span>)}</div>
    {answer.bars.map((b,i) => <div key={`${b.label}-${i}`} className="mt-2 grid grid-cols-[minmax(90px,1fr)_minmax(0,2fr)_3rem] items-center gap-2 text-xs"><span className="min-w-0 leading-tight">{b.label}</span><svg viewBox="0 0 460 22" className="h-6 w-full" aria-hidden><line x1="35" x2="425" y1="11" y2="11" className="stroke-border" strokeWidth="2" /><line x1={zero} x2={zero} y1="0" y2="22" className="stroke-muted-foreground" /><rect x={Math.min(zero,x(b.value))} y="3" width={Math.max(2,Math.abs(x(b.value)-zero))} height="16" rx="4" className={signed && b.value < 0 ? 'fill-peach-foreground' : 'fill-primary'} /></svg><b className={signed && b.value < 0 ? 'text-destructive tabular-nums' : 'text-success tabular-nums'}>{signed && b.value >= 0 ? '+' : ''}{b.value.toFixed(2)}</b></div>)}
  </div>;
}
export function HomeAnalyst({ m, rows, waves, teamId, label, plans, blocks, inputRef, headcount, expanded, onExpandedChange }: HomeData & { inputRef: RefObject<HTMLInputElement | null>; headcount: number; expanded: boolean; onExpandedChange: (expanded: boolean) => void }) {
  const analyst = useAnalyst(), f = useHomeFilters();
  const [text,setText] = useState(''), [question,setQuestion] = useState<string | null>(null), [earlier,setEarlier] = useState<string[]>([]);
  const [error,setError] = useState(''), [notice,setNotice] = useState(''), [trace,setTrace] = useState(false);
  const defaultQuestion = `What changed most since ${m.cmp.label}?`;
  const current = question ?? defaultQuestion;
  const running = plans.find(p => p.status === 'in_progress' && !p.is_simulated) ?? plans.find(p => p.status === 'accepted' && !p.is_simulated);
  const plan = running?.focus_item ? { number: planNumber(plans,running.plan_id) ?? 0, focus:running.focus_item } : null;
  const focus = f.focus ?? m.priority?.item ?? 'Q01';
  const items = m.itemScores.map(s => ({ id:s.id, name:label(s.id) }));
  const other = m.benchOptions.find(b => b.key === (m.bench.key === 'function' ? 'company' : 'function'));
  const changes = m.itemScores.map(s => ({ id:s.id, change: rows.length && m.cmp.available ? buildItemChange(s.id) : null })).filter((s): s is { id:string; change:number } => s.change != null).sort((a,b) => a.change-b.change);
  function buildItemChange(id: string) { return itemChange(rows,teamId,id,m.view.ids,m.cmp.ids); }
  const answer = buildAnswer({ question:current, items, rows, teamId, waves, view:m.view, cmp:m.cmp, bench:m.bench, focus:f.focus, blocks:blocks.filter(b => availableBlock(b,Date.now())).map(b => ({ q12_item:b.q12_item, title:b.name })), plan });
  const chips = [defaultQuestion, `Why is ${focus} ${label(focus)} low?`, `How do we compare with ${other?.label ?? 'Company overall'}?`, ...(plan ? [`Is Plan #${plan.number} working?`] : []), 'Where should I start?'];
  function ask(raw: string) {
    const q = raw.trim();
    if (!q) { setError('Type a question first, or pick one below.'); inputRef.current?.focus(); return; }
    setError(''); setNotice(''); setTrace(false);
    if (q !== current) setEarlier(prev => [current,...prev.filter(p => p !== current && p !== q)].slice(0,4));
    setQuestion(q); setText('');
    const intent = detectIntent(q,items).intent;
    const fn = m.benchOptions.find(b => b.key === 'function');
    if (intent === 'compare' && fn && (q.toLowerCase().includes(fn.short.toLowerCase()) || /same function|misma funcion|misma función/i.test(q))) {
      if (fn.available) f.setBench('function'); else setNotice(fn.reason ?? 'This benchmark is unavailable.');
    }
    if (intent === 'compare' && /company|empresa/i.test(q) && !q.toLowerCase().includes(fn?.short.toLowerCase() ?? '__no_function__')) f.setBench('company');
    if (intent === 'fallback') window.dispatchEvent(new CustomEvent('hu:ask',{ detail:q }));
  }
  function act(a: Action) {
    if (a.kind === 'question' && a.question) { ask(a.question); return; }
    if (a.kind === 'benchmark' && a.benchmark) {
      const option = m.benchOptions.find(b => b.key === a.benchmark);
      if (!option?.available) { setNotice(option?.reason ?? 'No reportable benchmark.'); return; }
      setNotice(''); f.setBench(a.benchmark); return;
    }
    if (a.kind === 'choose') { f.setChooser(true); scrollHome('home-focus'); return; }
    if (a.item) f.setSelectedItem(a.item);
    if (a.kind === 'focus' && a.item) { f.setFocus(a.item === m.priority?.item ? null : a.item); scrollHome('home-focus'); }
    else if (a.kind === 'gaps' || a.kind === 'shape') { f.setBenchmarkMode(a.kind); scrollHome('home-benchmark'); }
    else scrollHome('home-trend');
  }
  return <section id="home-analyst" aria-label="Home analyst" className="scroll-mt-32 rounded-3xl border border-lavender bg-analyst-panel p-5 shadow-card sm:p-7">
    <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><AnalystPortrait className="size-14 shrink-0 border-card ring-2 ring-card" label={false} /><div className="min-w-0"><h2 className="font-display text-2xl font-bold">Ask {analyst.name}, your analyst</h2><p className="mt-1 text-sm text-muted-foreground">Answers use your team data for {m.view.label}. They update when you change the time frame.</p></div></div><Button type="button" variant="ghost" size="icon" className="shrink-0 rounded-full text-lavender-foreground hover:bg-card" aria-label={expanded ? 'Collapse analyst' : 'Expand analyst'} help={expanded ? 'Hide questions and answers.' : 'Open questions and answers.'} aria-expanded={expanded} aria-controls="home-analyst-content" onClick={() => onExpandedChange(!expanded)}><ChevronDown className={`size-5 transition-transform duration-200 motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} /></Button></div>
    <div id="home-analyst-content" hidden={!expanded}>
    <div className="mt-4 flex flex-wrap gap-2">{['Orchestrator','Data agent','Evidence agent'].map(name => <Hint key={name} text="The full chat uses these agents. Home answers use the existing survey data and fixed calculation rules, with no agent calls."><span className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[11px] font-bold"><span className="size-1.5 rounded-full bg-success" />{name}</span></Hint>)}</div>
    <form className="mt-5 flex flex-col gap-2 sm:flex-row" onSubmit={e => { e.preventDefault(); ask(text); }}><Input ref={inputRef} aria-label="Question for your Home analyst" value={text} onChange={e => setText(e.target.value)} placeholder={`Why did ${label(changes[0]?.id ?? focus)} drop? How do we compare with ${m.bench.key === 'off' ? 'Company overall' : m.bench.label}?`} className="h-14 min-w-0 rounded-2xl border-lavender bg-card px-4 text-sm" /><Button type="submit" className="h-14 rounded-2xl bg-lavender px-6 text-lavender-foreground hover:bg-lavender/80"><Send className="size-4" />Ask</Button></form>
    {error && <p className="mt-2 text-sm text-destructive" role="alert">{error}</p>}
    <div className="mt-3 flex flex-wrap gap-2" aria-label="Analyst suggestions">{chips.map(q => <Button key={q} variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal rounded-full border-lavender bg-card px-3 py-2 text-left text-xs" onClick={() => ask(q)}>{q}</Button>)}</div>
    {notice && <p className="mt-3 rounded-xl bg-card p-3 text-sm" role="status">{notice}</p>}
    <article key={`${current}-${m.view.label}-${m.cmp.label}-${m.bench.key}`} className="mt-5 min-w-0 animate-in rounded-2xl bg-card p-5 fade-in duration-200 sm:p-6" aria-label="Analyst answer" aria-live="polite">
      <div className="flex justify-end"><p className="max-w-[90%] rounded-2xl rounded-br-sm bg-lavender px-4 py-3 text-sm text-lavender-foreground">{current}</p></div>
      <p className="mt-4 text-[11px] text-muted-foreground">{analyst.name} · {m.view.label} vs {m.cmp.label} · {m.bench.key === 'off' ? 'Benchmark off' : m.bench.label}</p>
      <h3 className="mt-2 font-display text-xl font-bold" data-testid="analyst-answer-title">{answer.title}</h3>
      <div className="mt-2 space-y-1 text-sm leading-relaxed text-muted-foreground">{answer.sentences.map(s => <p key={s}>{s}</p>)}</div>
      {answer.bars.length > 0 && <AnswerChart answer={answer} />}
      {answer.note && <p className="mt-4 rounded-xl bg-muted p-3 text-xs leading-relaxed text-muted-foreground">{answer.note}</p>}
      <div className="mt-4 flex flex-wrap gap-2">{answer.actions.map(a => <Button key={a.label} className="h-auto min-h-10 max-w-full whitespace-normal rounded-full text-xs" onClick={() => act(a)}>{a.label}<ArrowRight className="size-3" /></Button>)}</div>
      {answer.intent !== 'fallback' && <><Button variant="ghost" className="mt-3 h-auto whitespace-normal px-0 text-xs text-lavender-foreground" aria-expanded={trace} onClick={() => setTrace(!trace)}>Show how I got this<ChevronDown className="size-3" /></Button>{trace && <ol className="mt-3 space-y-4 border-t pt-4 text-xs leading-relaxed"><li><b>1 · Understood the question</b><p>Checked {answer.intent === 'item' ? 'the named engagement item' : answer.intent} using the current Home filters.</p></li><li><b>2 · Data source and read-only query</b><p>Home calculated this from already-loaded team results. This equivalent SQL shows the source rows; no Data agent query was run for this answer.</p><pre className="mt-2 max-h-64 overflow-auto rounded-xl bg-primary p-4 text-primary-foreground"><code>{answer.sql}</code></pre></li><li><b>3 · Privacy check</b><p>{answer.respondents != null && answer.respondents >= 5 ? `${answer.respondents} of ${headcount} people answered (minimum across the shown surveys). Team results need at least 5.` : 'No reportable team results. Team results need at least 5.'}</p></li><li><b>4 · Evidence safeguard</b><p>{answer.intent === 'plan' && answer.early ? `${answer.waveIds.filter(id => id !== 'W0').length} pulse(s) is a short window. This is an early signal.` : 'Every number comes from the existing survey rows. No causes are claimed.'} Fixed rules checked this answer; no Evidence agent call was made.</p></li></ol>}</>}
    </article>
    {earlier.length > 0 && <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-xs font-bold">Earlier questions</span>{earlier.map(q => <Button key={q} variant="link" className="h-auto max-w-full whitespace-normal p-0 text-left text-xs text-lavender-foreground" onClick={() => ask(q)}>{q}</Button>)}</div>}
    </div>
  </section>;
}
