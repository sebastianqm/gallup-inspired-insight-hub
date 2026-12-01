import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn, planNumber } from '@/lib/utils';
import { fmt, signed } from '../kit';
import { PYRAMID, itemHealth, pyramidLevels } from '@/lib/pyramid.rules';
import * as tf from '@/lib/timeframe.rules';
import { availableBlock } from '@/lib/maturity.rules';
import type { Tables } from '@/integrations/supabase/types';
import type { TimeframeModel } from './useTimeframe';
import { useHomeFilters } from './HomeFilters';
import flag from '@/assets/home/start-flag.svg';

export type HomePlan = Tables<'plans'> & { plan_blocks: Tables<'plan_blocks'>[]; events: Tables<'events'>[] };
export type HomeData = { m: TimeframeModel; rows: tf.ScoreRow[]; waves: tf.WaveRow[]; teamId: string; label: (id: string) => string; plans: HomePlan[]; blocks: Tables<'blocks'>[] };
export const panel = 'min-w-0 rounded-3xl border bg-card p-5 shadow-card sm:p-6';
export const levelName = (id: string) => PYRAMID.find(l => (l.ids as readonly string[]).includes(id))?.name ?? '';
export function Delta({ value }: { value: number | null }) {
  const d = tf.direction(value);
  return <span className={cn('font-bold tabular-nums', d === 'up' ? 'text-success' : d === 'down' ? 'text-destructive' : 'text-muted-foreground')}>{value == null ? '—' : `${d === 'up' ? '↑' : d === 'down' ? '↓' : '→'} ${signed(value)}`}</span>;
}
export function HomeFocus({ m, rows, waves: _waves, teamId, label, plans, blocks }: HomeData) {
  const f = useHomeFilters(), nav = useNavigate();
  const [chooser, setChooser] = useState(false);
  const priority = m.priority;
  const focus = f.focus ?? priority?.item;
  const chosen = !!focus && focus !== priority?.item;
  const score = m.itemScores.find(s => s.id === focus);
  const change = (id: string) => m.cmp.available ? tf.itemChange(rows, teamId, id, m.view.ids, m.cmp.ids) : null;
  const open = plans.filter(p => ['accepted', 'in_progress', 'proposed'].includes(p.status));
  const plan = open.find(p => p.focus_item === focus);
  const ready = (id: string) => blocks.filter(b => b.q12_item === id && availableBlock(b, Date.now())).length;
  const pickFocus = (id: string) => { f.setFocus(id === priority?.item ? null : id); f.setSelectedItem(id); setChooser(false); };
  const strengths = [...m.itemScores].sort((a, b) => b.team - a.team || a.id.localeCompare(b.id)).slice(0, 2);
  const next = m.itemScores.find(s => s.id === priority?.next);
  if (!priority || !focus || !score) return null;
  return <>
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section className={panel} aria-label="Engagement pyramid">
        <h3 className="font-display text-2xl font-bold">Engagement pyramid</h3>
        <p className="mt-1 text-sm text-muted-foreground">Average for {m.view.label}. Arrows show change vs {m.cmp.label}. Tap an item to explore it.</p>
        <div className="my-5 flex flex-wrap gap-2 text-[11px] font-bold"><span className="rounded-full bg-peach px-3 py-1 text-peach-foreground">Below 3.5</span><span className="rounded-full bg-sun px-3 py-1 text-sun-foreground">3.5 to 3.99</span><span className="rounded-full bg-mint px-3 py-1 text-mint-foreground">4.0 and up</span></div>
        <div className="space-y-5" data-testid="gallup-pyramid">
          {[...pyramidLevels(m.itemScores)].reverse().map(l => {
            const prev = l.ids.map(change).filter((v): v is number => v != null);
            const delta = prev.length === l.ids.length ? prev.reduce((a, b) => a + b, 0) / prev.length : null;
            return <div key={l.key} className="home-pyramid-row">
              <div className="min-w-0"><h4 className="text-sm font-bold">{l.name}</h4><p className="text-[11px] text-muted-foreground">{l.key === 'growth' ? 'How can I grow?' : l.key === 'teamwork' ? 'Do I belong here?' : l.question}</p></div>
              <div className={cn('home-pyramid-tray', `home-pyramid-${l.key}`)}>
                {l.ids.map(id => { const s = m.itemScores.find(x => x.id === id); const health = s ? itemHealth(s) : 'unknown'; return <Button key={id} variant="ghost" onClick={() => f.setSelectedItem(id)} aria-label={`Explore ${id} ${label(id)}`} aria-pressed={f.selectedItem === id} className={cn('relative h-auto min-h-32 min-w-0 flex-1 flex-col gap-1 whitespace-normal rounded-xl px-1 py-3 text-center shadow-sm hover:-translate-y-0.5', health === 'crack' ? 'bg-peach text-peach-foreground hover:bg-peach' : health === 'strong' ? 'bg-mint text-mint-foreground hover:bg-mint' : 'bg-sun text-sun-foreground hover:bg-sun', f.selectedItem === id && 'ring-2 ring-primary ring-offset-2')}>
                  {(id === priority.item || (chosen && id === focus)) && <span className={cn('absolute -top-2.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold', id === priority.item ? 'bg-primary text-primary-foreground' : 'bg-lavender text-lavender-foreground')}>{id === priority.item ? 'Start here' : 'Your choice'}</span>}
                  <span className="text-[10px] font-extrabold">{id}</span><span className="font-display text-xl font-bold tabular-nums">{fmt(s?.team, 2)}</span><span className="text-[10px]"><Delta value={change(id)} /></span><span className="mt-1 text-[10px] font-semibold leading-tight">{label(id)}</span>
                </Button>; })}
              </div>
              <div className="text-right"><p className="font-display text-lg font-bold tabular-nums">{fmt(l.mean, 2)}</p><span className="text-[10px]"><Delta value={delta} /></span></div>
            </div>;
          })}
        </div>
        <p className="mt-6 rounded-2xl bg-muted p-4 text-xs leading-relaxed text-muted-foreground">Read it from the base up. Like Gallup Access, HuddleUp looks at Q01 to Q06 first and only moves to the top levels when all six are strong.</p>
      </section>
      <section className="min-w-0 rounded-3xl bg-primary text-primary-foreground shadow-card" aria-label="Current focus">
        <div className="p-6 sm:p-7">
          <span className={cn('rounded-full px-3 py-1 text-xs font-extrabold', chosen ? 'bg-lavender text-lavender-foreground' : 'bg-mint text-mint-foreground')}>{chosen ? 'Your choice' : 'Start here'}</span>
          <p className="mt-5 text-xs font-semibold text-primary-foreground/75">{focus} · {levelName(focus)}</p><h3 className="mt-1 font-display text-4xl font-bold leading-tight">{label(focus)}</h3>
          <div className="mt-5 grid grid-cols-3 gap-2 rounded-2xl bg-card p-4 text-card-foreground"><div><p className="text-[10px] text-muted-foreground">Your team</p><b className="font-display text-2xl">{fmt(score.team, 2)}</b></div><div><p className="text-[10px] text-muted-foreground">{m.benchOn ? m.bench.short : 'Benchmark off'}</p><b className="font-display text-2xl">{fmt(score.company, 2)}</b></div><div><p className="text-[10px] text-muted-foreground">Change vs {m.cmp.span}</p><span className="text-lg"><Delta value={change(focus)} /></span></div><p className="col-span-3 pt-2 text-[10px] text-muted-foreground">{m.view.label}</p></div>
          <p className="mt-4 text-sm leading-relaxed text-primary-foreground/85">{chosen ? 'You chose this area.' : priority.reason === 'lower_half_first' ? 'Lowest of the first six elements. The levels above rest on these.' : 'The first six elements are all 4.0 or higher. This is your lowest element overall.'}</p>
          <div className="mt-5 space-y-2"><Button variant="secondary" className="h-auto min-h-10 w-full whitespace-normal rounded-full bg-card text-primary hover:bg-card/90" disabled={!plan && !ready(focus)} onClick={() => plan ? nav({ to: '/builder', search: { plan: plan.plan_id } }) : nav({ to: '/builder', search: { step: 1, area: focus } })}>{plan ? `Open Plan #${planNumber(plans, plan.plan_id)}` : 'Build my action plan'}<ArrowRight /></Button><Button variant="ghost" aria-expanded={chooser} className="w-full rounded-full border border-primary-foreground/40 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground" onClick={() => setChooser(!chooser)}>Choose another area</Button></div>
          {!plan && !ready(focus) && <p className="mt-2 text-xs text-primary-foreground/75">No approved activities for this area yet.</p>}
          {chosen && <Button variant="link" className="h-auto px-0 py-2 text-primary-foreground" onClick={() => pickFocus(priority.item)}>Back to suggested ({priority.item})</Button>}
          <Link to="/coach" className="mt-3 block text-center text-xs font-semibold underline underline-offset-4">Talk it through with the coach</Link>
          <div className="mt-6 border-t border-primary-foreground/20 pt-4"><h4 className="text-xs font-bold">Next in line</h4>{next && <Button variant="ghost" className="mt-2 h-auto w-full justify-between whitespace-normal px-0 text-left text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground" onClick={() => f.setSelectedItem(next.id)}><span>{next.id} · {label(next.id)}</span><b>{fmt(next.team, 2)}</b><ArrowRight /></Button>}<h4 className="mt-4 text-xs font-bold">Strengths to protect</h4><div className="mt-2 grid grid-cols-2 gap-2">{strengths.map(s => <Button key={s.id} variant="ghost" className="h-auto min-w-0 flex-col items-start whitespace-normal rounded-xl bg-mint p-3 text-left text-mint-foreground hover:bg-mint/90" onClick={() => f.setSelectedItem(s.id)}><b className="text-xs">{s.id} · {fmt(s.team, 2)}</b><span className="text-xs leading-tight">{label(s.id)}</span></Button>)}</div></div>
        </div><img src={flag} alt="" className="w-full rounded-b-3xl" />
      </section>
    </div>
    {chooser && <section className={cn(panel, 'mt-5 animate-in fade-in duration-200')} aria-label="Choose an area"><div className="flex items-start justify-between gap-3"><div><h3 className="font-display text-2xl font-bold">Choose the area you want to work on</h3><p className="mt-1 text-sm text-muted-foreground">HuddleUp suggests {priority.item} {label(priority.item)}. You can pick any item and run more than one plan.</p><p className="mt-1 text-xs text-muted-foreground">{m.view.label} · changes vs {m.cmp.label}</p></div><Button variant="ghost" size="sm" onClick={() => setChooser(false)}><X />Close</Button></div><div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{PYRAMID.map(l => <div key={l.key}><h4 className="mb-2 text-sm font-bold">{l.name}</h4><div className="space-y-2">{l.ids.map(id => { const s = m.itemScores.find(x => x.id === id), p = open.find(x => x.focus_item === id); const tag = id === focus ? 'Current focus' : id === priority.item ? 'Suggested' : p ? `Plan #${planNumber(plans, p.plan_id)} running` : `${ready(id)} activities ready`; return <Button key={id} variant="ghost" aria-pressed={focus === id} className={cn('h-auto w-full flex-col items-stretch whitespace-normal rounded-xl p-3 text-left', focus === id ? 'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground' : 'bg-muted')} onClick={() => pickFocus(id)}><span className="text-xs font-bold">{id} {label(id)}</span><span className="flex justify-between text-sm"><b>{fmt(s?.team, 2)}</b><Delta value={change(id)} /></span><span className="text-[10px] opacity-80">{tag}</span></Button>; })}</div></div>)}</div></section>}
  </>;
}