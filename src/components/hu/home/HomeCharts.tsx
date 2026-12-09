import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { fmt, signed } from '../kit';
import * as tf from '@/lib/timeframe.rules';
import { trendWindows, gapBand, gapBarWidth, gapScale } from '@/lib/home-analysis.rules';
import { useHomeFilters } from './HomeFilters';
import { Delta, levelName, panel, type HomeData } from './HomeFocus';

const gapColors = { low: 'bg-peach-foreground/25 text-peach-foreground', below: 'bg-peach text-peach-foreground', neutral: 'bg-muted text-muted-foreground', above: 'bg-mint text-mint-foreground', high: 'bg-success/25 text-mint-foreground' };
const dateLabel = (id: string, waves: tf.WaveRow[]) => { const d = waves.find(w => w.wave_id === id)?.wave_date; return d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }) : id; };
const pointDate = (id: string, waves: tf.WaveRow[]) => { const d = waves.find(w => w.wave_id === id)?.wave_date; return d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : id; };

export function HomeTrend({ m, rows, waves, teamId, label }: HomeData) {
  const f = useHomeFilters();
  const [active, setActive] = useState<string | null>(null);
  const item = f.selectedItem;
  const t = trendWindows(rows, teamId, waves, item, f.range, f.compare);
  const val = (ids: string[], teams = [teamId]) => item ? tf.itemValue(rows, teams, item, ids) : tf.engagement(rows, teams, ids);
  const value = val(t.view.ids), prev = t.cmp.available ? val(t.cmp.ids) : null;
  const bench = m.benchOn ? val(t.view.ids, m.bench.teamIds) : null;
  const delta = value != null && prev != null ? value - prev : null, gap = value != null && bench != null ? value - bench : null;
  const name = item ? label(item) : 'Overall engagement';
  const ids = [...t.history, ...t.pulses];
  const plot = ids.map((id, i) => ({ id, x: 45 + i * (630 / Math.max(1, ids.length - 1)), y: val([id]), bench: m.benchOn && !t.pulses.includes(id) ? val([id], m.bench.teamIds) : null, pulse: t.pulses.includes(id) }));
  const y = (v: number) => 235 - ((v - 1) / 4) * 200;
  const path = (points: typeof plot, key: 'y' | 'bench') => points.filter(p => p[key] != null).map((p, i) => `${i ? 'L' : 'M'}${p.x},${y(p[key] ?? 1)}`).join(' ');
  const selected = plot.find(p => p.id === active);
  const info = (p: typeof plot[number]) => `${p.pulse ? `Pulse ${p.id === 'W1' ? '1' : '2'} · ` : ''}${pointDate(p.id, waves)} · Your team ${fmt(p.y, 2)}${p.pulse ? ' · pulse, team only' : p.bench == null ? ' · Benchmark off' : ` · ${m.bench.label} ${fmt(p.bench, 2)} (${signed((p.y ?? 0) - p.bench)})`}`;
  const bands = (win: string[], kind: string) => { const pts = plot.filter(p => win.includes(p.id)); if (!pts.length) return null; return <rect x={(pts[0]?.x ?? 45) - 10} y="22" width={(pts.at(-1)?.x ?? 45) - (pts[0]?.x ?? 45) + 20} height="217" rx="5" className={kind} />; };
  return <section id="home-trend" className={cn(panel, 'scroll-mt-32')} aria-label="Trend">
    <div className="flex items-start justify-between gap-2"><div><p className="text-xs font-bold text-muted-foreground">{item ? `${item} · ${levelName(item)}` : 'Overall engagement · all 12 areas'}</p><h3 className="mt-1 font-display text-2xl font-bold">{name} over time</h3></div><Button variant={item ? 'outline' : 'secondary'} size="sm" className="rounded-full" aria-pressed={!item} onClick={() => { f.setSelectedItem(null); setActive(null); }}>All 12 areas</Button></div>
    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{name} averaged {fmt(value, 2)} for {t.view.label}{delta != null ? `, ${tf.direction(delta) === 'up' ? 'up' : tf.direction(delta) === 'down' ? 'down' : 'about flat'} ${Math.abs(delta).toFixed(2)} vs ${t.cmp.label}` : `; ${t.cmp.reason ?? 'no comparison available'}`}{gap != null ? `, and ${Math.abs(gap).toFixed(2)} ${gap >= 0 ? 'above' : 'below'} ${m.bench.label}` : m.benchOn ? '' : '. Benchmark off'}.</p>
    {!item && <p className="mt-2 rounded-xl bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground">This is the average of all 12 areas, not one single area. Select an area in the pyramid to see its own change.</p>}
    {item && t.pulses.length > 0 && <p className="mt-2 rounded-xl bg-lavender/60 px-3 py-2 text-xs leading-relaxed text-lavender-foreground">Average, change and benchmark use the same full-survey window as the pyramid. Follow-up pulses are extra points on the chart only.</p>}
    <div className="my-5 grid grid-cols-3 gap-2"><div className="rounded-xl bg-muted p-3"><p className="text-[10px] text-muted-foreground">Average · {t.view.label}</p><b className="font-display text-xl">{fmt(value, 2)}</b></div><div className="rounded-xl bg-muted p-3"><p className="text-[10px] text-muted-foreground">Change vs {t.cmp.label}</p><Delta value={delta} /></div><div className="rounded-xl bg-muted p-3"><p className="text-[10px] text-muted-foreground">Gap to {m.benchOn ? m.bench.label : 'benchmark off'}</p><Delta value={gap} /></div></div>
    <svg viewBox="0 0 720 285" className="block w-full" aria-label={`${name}, last 24 full surveys${t.pulses.length ? ' and follow-up pulses' : ''}`}>
      {bands(t.view.ids, 'fill-mint/65')}{bands(t.cmp.ids, 'fill-muted/40 stroke-muted-foreground/40 [stroke-dasharray:4_4]')}{bands(t.pulses, 'fill-lavender/65')}
      {[1, 2, 3, 4, 5].map(v => <g key={v}><line x1="40" x2="695" y1={y(v)} y2={y(v)} className="stroke-border" /><text x="25" y={y(v) + 4} className="fill-muted-foreground text-[11px]">{v}</text></g>)}
      {m.benchOn && <path d={path(plot.filter(p => !p.pulse), 'bench')} className="fill-none stroke-muted-foreground" strokeWidth="2" strokeDasharray="5 5" />}
      <path d={path(plot.filter(p => !p.pulse), 'y')} className="fill-none stroke-primary" strokeWidth="3" />
      {t.pulses.length > 0 && <path d={path(plot.filter(p => p.id === 'W0' || p.pulse), 'y')} className="fill-none stroke-lavender-foreground" strokeWidth="2" strokeDasharray="3 5" />}
      {m.cells.filter(c => c.plans.length).map(c => { const p = plot.find(p => p.id === c.id); return p ? <g key={c.id}><line x1={p.x} x2={p.x} y1="20" y2="239" className="stroke-lavender-foreground" strokeDasharray="4 5" /><text x={p.x - 4} y="13" textAnchor="end" className="fill-lavender-foreground text-[10px] font-bold">Plan #{c.plans.join(', #')}</text></g> : null; })}
      {plot.map((p, i) => <g key={p.id}>{p.y != null && <circle cx={p.x} cy={y(p.y)} r={p.pulse ? 5 : t.view.ids.includes(p.id) || p.id === active ? 4 : 3} className={cn('cursor-pointer outline-none focus:stroke-ring', p.pulse ? 'fill-card stroke-lavender-foreground' : 'fill-primary stroke-card')} strokeWidth="2" role="button" tabIndex={0} aria-label={info(p)} onMouseEnter={() => setActive(p.id)} onClick={() => setActive(p.id)} onFocus={() => setActive(p.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActive(p.id); } }}><title>{info(p)}</title></circle>}{(i % 4 === 0 || p.pulse || p.id === 'W0') && <text x={p.x} y="261" textAnchor="middle" className={cn('text-[10px]', p.pulse ? 'fill-lavender-foreground' : 'fill-muted-foreground')}>{p.pulse ? p.id === 'W1' ? 'P1' : 'P2' : dateLabel(p.id, waves)}</text>}</g>)}
    </svg>
    <div className="min-h-12 rounded-xl bg-muted px-3 py-2 text-xs" role="status" data-testid="trend-point-readout">{selected ? info(selected) : `${t.view.label} · ${m.benchOn ? m.bench.label : 'Benchmark off'}`}</div>
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[10px] text-muted-foreground"><span>● Your team</span>{m.benchOn && <span>┄ {m.bench.label}</span>}<span className="rounded bg-mint px-2 text-mint-foreground">Viewing</span><span className="rounded border border-dashed px-2">Compared period</span>{t.pulses.length > 0 && <span className="text-lavender-foreground">○ Follow-up pulses</span>}</div>
    <p className="mt-4 text-xs text-muted-foreground">This chart shows the change observed after a plan.</p>
  </section>;
}

export function HomeBenchmark({ m, label }: HomeData) {
  const f = useHomeFilters(), [hover, setHover] = useState<string | null>(null);
  const mode = f.benchmarkMode, setMode = f.setBenchmarkMode;
  const selected = m.itemScores.find(s => s.id === (hover ?? f.selectedItem ?? f.focus ?? m.priority?.item));
  const gapItems = m.itemScores.map(s => ({ ...s, gap: s.company == null ? null : s.team - s.company })).sort((a, b) => (a.gap ?? 0) - (b.gap ?? 0));
  const scale = gapScale(gapItems.map(s => s.gap));
  const largestBelow = gapItems.find(s => s.gap != null && s.gap < 0);
  const largestAbove = [...gapItems].reverse().find(s => s.gap != null && s.gap > 0);
  const coord = (i: number, v: number, r = 120) => { const a = i * 2 * Math.PI / 12 - Math.PI / 2; return `${180 + Math.cos(a) * r * v / 5},${160 + Math.sin(a) * r * v / 5}`; };
  return <section className={cn(panel, 'flex flex-col')} aria-label="Team vs benchmark"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-display text-2xl font-bold">Team vs benchmark</h3><div role="group" aria-label="Benchmark view" className="flex rounded-full bg-muted p-1">{(['shape', 'gaps'] as const).map(key => <Button key={key} size="sm" variant={mode === key ? 'default' : 'ghost'} className="rounded-full" aria-pressed={mode === key} onClick={() => setMode(key)}>{key === 'shape' ? 'Shape' : 'Gaps'}</Button>)}</div></div><p className="mt-1 text-xs text-muted-foreground">{m.view.label} · {m.benchOn ? m.bench.label : 'Benchmark off'}</p>
    {mode === 'shape' ? <svg viewBox="0 0 360 325" className="mx-auto my-4 w-full max-w-sm" aria-label="12-item radar">
      {[1, 2, 3, 4, 5].map(v => <polygon key={v} points={tf.ITEM_IDS.map((_, i) => coord(i, v)).join(' ')} className="fill-none stroke-border" />)}
      {tf.ITEM_IDS.map((id, i) => { const [x, y] = coord(i, 5).split(',').map(Number); return <line key={id} x1="180" y1="160" x2={x} y2={y} className="stroke-border" />; })}
      {m.benchOn && <polygon points={m.itemScores.map((s, i) => coord(i, s.company ?? 0)).join(' ')} className="fill-none stroke-muted-foreground" strokeWidth="2" strokeDasharray="5 4" />}
      <polygon points={m.itemScores.map((s, i) => coord(i, s.team)).join(' ')} className="fill-primary/25 stroke-primary" strokeWidth="2.5" />
      {m.itemScores.map((s, i) => { const [x, y] = coord(i, 5, 146).split(',').map(Number); return <text key={s.id} x={x} y={(y ?? 0) + 4} textAnchor="middle" className={cn('cursor-pointer text-[12px] font-bold outline-none', selected?.id === s.id ? 'fill-primary underline' : 'fill-muted-foreground')} role="button" tabIndex={0} aria-label={`Select ${s.id} ${label(s.id)}`} onMouseEnter={() => setHover(s.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(s.id)} onBlur={() => setHover(null)} onClick={() => f.setSelectedItem(s.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f.setSelectedItem(s.id); } }}>{s.id}</text>; })}
    </svg> : !m.benchOn ? <p className="my-auto py-16 text-center text-sm text-muted-foreground">Turn a benchmark on to see where the gaps are.</p> : <div className="my-5">
      <div className="mb-5 rounded-2xl bg-lavender/60 p-4 text-sm leading-relaxed text-lavender-foreground" data-testid="gap-takeaway">
        <p className="text-xs font-extrabold uppercase tracking-wide">What stands out</p>
        <p className="mt-1">{largestBelow ? <><b>{largestBelow.id} {label(largestBelow.id)}</b> is furthest below {m.bench.label} ({signed(largestBelow.gap)}).</> : <>No item is below {m.bench.label}.</>}{largestAbove ? <> <b>{largestAbove.id} {label(largestAbove.id)}</b> is furthest above ({signed(largestAbove.gap)}).</> : null}</p>
      </div>
      <div className="mb-2 grid grid-cols-[minmax(0,1.2fr)_minmax(5rem,1fr)_3.5rem] items-end gap-2 px-2 text-[10px] font-semibold text-muted-foreground">
        <span>Item · team vs benchmark</span><span className="relative flex justify-between"><span>−{scale.toFixed(2)}</span><span className="absolute left-1/2 -translate-x-1/2">0</span><span>+{scale.toFixed(2)}</span></span><span className="text-right">Gap</span>
      </div>
      <div className="space-y-1">{gapItems.map(s => <Button key={s.id} variant="ghost" aria-pressed={f.selectedItem === s.id} className={cn('grid h-auto w-full grid-cols-[minmax(0,1.2fr)_minmax(5rem,1fr)_3.5rem] items-center gap-2 whitespace-normal rounded-xl px-2 py-2.5', f.selectedItem === s.id && 'bg-mint')} onMouseEnter={() => setHover(s.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(s.id)} onBlur={() => setHover(null)} onClick={() => f.setSelectedItem(s.id)} aria-label={`Select ${s.id} ${label(s.id)}: your team ${fmt(s.team, 2)}, ${m.bench.label} ${fmt(s.company, 2)}, gap ${signed(s.gap)}`}>
        <span className="min-w-0 text-left"><span className="block text-xs leading-tight"><b>{s.id}</b> <span className="font-medium">{label(s.id)}</span></span><span className="mt-1 block text-[10px] tabular-nums text-muted-foreground">{fmt(s.team, 2)} vs {fmt(s.company, 2)}</span></span>
        <span className="relative flex h-5 items-center" aria-hidden><span className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-muted" /><span className="absolute left-1/2 top-0 h-full w-px bg-muted-foreground/50" />{s.gap != null && s.gap !== 0 && <span className={cn('absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full', s.gap < 0 ? 'right-1/2 bg-peach-foreground' : 'left-1/2 bg-success')} style={{ width: `${gapBarWidth(s.gap, scale)}%` }} />}</span>
        <span className={cn('text-right text-sm font-extrabold tabular-nums', s.gap != null && s.gap < 0 ? 'text-destructive' : s.gap != null && s.gap > 0 ? 'text-success' : 'text-muted-foreground')}>{signed(s.gap)}</span>
      </Button>)}</div>
      <p className="mt-3 text-center text-[10px] text-muted-foreground">Bars show the difference in average score. Left is below {m.bench.label}; right is above.</p>
    </div>}
    <div className="mt-auto rounded-2xl bg-muted p-3 text-xs leading-relaxed" role="status" data-testid="benchmark-readout">{selected ? <><b>{selected.id} {label(selected.id)}</b> · {fmt(selected.team, 2)}{m.benchOn && selected.company != null ? <> vs {m.bench.label} {fmt(selected.company, 2)} ({signed(selected.team - selected.company)})</> : ' · Benchmark off'}</> : 'No reportable results'}</div>
  </section>;
}

export function HomeHeatmap({ m, rows, waves, teamId, label }: HomeData) {
  const f = useHomeFilters(), ids = m.surveys.slice(-12);
  return <section className={panel} aria-label="Item-by-item heatmap"><h3 className="font-display text-2xl font-bold">Where and when the gaps open</h3><p className="mt-1 text-sm text-muted-foreground">Each cell is the team score in that survey. {m.benchOn ? `Color shows the gap to ${m.bench.label}.` : 'Color shows item status; benchmark off.'} Dark headers are the surveys you are viewing.</p><p className="mt-1 text-xs text-muted-foreground">Viewing {m.view.label}. Grid: {tf.windowLabel(ids, waves)}.</p><div className="mt-5 overflow-x-auto"><table className="w-full min-w-[760px] border-separate border-spacing-1 text-center text-xs"><thead><tr><th className="w-44 text-left">Item</th>{ids.map(id => <th key={id} className={cn('rounded-lg px-1 py-3 text-[10px] font-bold', m.view.ids.includes(id) ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>{dateLabel(id, waves)}</th>)}</tr></thead><tbody>{tf.ITEM_IDS.map(item => <tr key={item}><th className="text-left"><Button variant="ghost" aria-pressed={f.selectedItem === item} className={cn('h-auto w-full justify-start whitespace-normal px-1 py-2 text-left text-[11px]', f.selectedItem === item && 'bg-mint')} onClick={() => f.setSelectedItem(item)}>{item} {label(item)}</Button></th>{ids.map(id => { const v = tf.itemValue(rows, [teamId], item, [id]), b = m.benchOn ? tf.itemValue(rows, m.bench.teamIds, item, [id]) : null, gap = v != null && b != null ? v - b : null; return <td key={id}><Button variant="ghost" className={cn('h-9 w-full rounded-md px-1 text-[11px] font-bold tabular-nums', m.benchOn ? gapColors[gapBand(gap)] : v == null ? 'bg-muted' : v < 3.5 ? 'bg-peach text-peach-foreground' : v >= 4 ? 'bg-mint text-mint-foreground' : 'bg-sun text-sun-foreground', !m.view.ids.includes(id) && 'opacity-45')} aria-label={`${item} ${dateLabel(id, waves)}: ${fmt(v, 2)}${b != null ? ` vs ${m.bench.label} ${fmt(b, 2)}, gap ${signed(gap)}` : ''}`} help={`${pointDate(id, waves)} · ${label(item)} · ${fmt(v, 2)}${b != null ? ` vs ${m.bench.label} ${fmt(b, 2)} (${signed(gap)})` : ' · Benchmark off'}`} onClick={() => f.setSelectedItem(item)}>{fmt(v, 1)}</Button></td>; })}</tr>)}</tbody></table></div><div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">{m.benchOn ? <><span>Below</span>{Object.entries(gapColors).map(([key, color]) => <span key={key} className={cn('h-3 w-7 rounded-sm', color)} aria-hidden />)}<span>Above</span></> : <><span className="rounded-full bg-peach px-2 py-1 text-peach-foreground">Below 3.5</span><span className="rounded-full bg-sun px-2 py-1 text-sun-foreground">3.5–3.99</span><span className="rounded-full bg-mint px-2 py-1 text-mint-foreground">4.0+</span></>}</div></section>;
}