import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Activity, RefreshCw } from 'lucide-react';
import { getLiveAgentsOverview } from '@/lib/agent-management.functions';
import { Button } from '@/components/ui/button';
import { Pill } from '@/components/hu/kit';
import { HelpLabel } from '@/components/hu/Hint';

const number = (n:number) => n.toLocaleString();
export function LiveAgents() {
  const [days,setDays] = useState<1|7|30>(30);
  const load = useServerFn(getLiveAgentsOverview);
  const q = useQuery({queryKey:['agent-live',days],queryFn:()=>load({data:{days}}),refetchInterval:15000});
  return <section aria-label="Live agents and tokens">
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-display text-xl font-bold">Live agents & tokens</h2><div className="mt-1 text-xs text-muted-foreground">{q.data ? `Updated ${new Date(q.data.updatedAt).toLocaleTimeString()}` : 'Live production'}</div></div>
      <div className="flex items-center gap-2"><div className="flex gap-1" role="group" aria-label="Consumption period">{([1,7,30] as const).map(d=><Button key={d} size="sm" variant={days===d?'default':'outline'} onClick={()=>setDays(d)} aria-pressed={days===d}>{d===1?'24 hours':`${d} days`}</Button>)}</div><Button size="icon" variant="ghost" aria-label="Refresh live agents" disabled={q.isFetching} onClick={()=>void q.refetch()}><RefreshCw className={q.isFetching?'animate-spin':''}/></Button></div>
    </div>
    {q.error && <p role="alert" className="mb-4 text-sm text-destructive">{q.error.message}</p>}
    {q.isPending && <p role="status" className="text-sm text-muted-foreground">Loading live agents…</p>}
    <div className="grid gap-4 lg:grid-cols-2">{q.data?.agents.map(a=><article key={a.key} className="min-w-0 rounded-lg border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-display text-lg font-bold"><Activity className="size-4 text-primary"/>{a.name}</h3><Pill tone={a.mode==='deployed'?'ok':'lavender'}>{a.mode==='deployed'?'Deployed':'Default · built-in'}</Pill></div>
      <div className="mt-4 border-b pb-4"><HelpLabel help="These are the pinned versions managers use, not the latest unsaved or published draft. Unavailable deployments use the original Default.">Version in live use</HelpLabel><div className="mt-2 text-sm font-semibold">{a.mode==='deployed'?`Prompt v${a.promptVersion ?? '—'} · Configuration v${a.configVersion ?? '—'}`:'Default · original production version'}</div>{a.model && <div className="mt-1 break-words text-xs text-muted-foreground">{a.provider} · {a.model}</div>}{a.unavailableDeployment && <div className="mt-2 text-xs text-destructive">Deployed version unavailable · Default is serving</div>}</div>
      <div className="my-5"><HelpLabel help="Reported production input plus output tokens for this agent during the selected period, including backup attempts. Isolated console tests are excluded. Cached input is shown separately and not added twice.">Reported tokens · {days===1?'24 hours':`${days} days`}</HelpLabel><div className="mt-2 text-3xl font-bold tabular-nums">{a.usage.calls===0?'0':a.usage.unreported===a.usage.calls?'—':number(a.usage.total)}</div></div>
      <dl className="grid grid-cols-3 gap-3 text-sm">{[{label:'Input',value:a.usage.input},{label:'Output',value:a.usage.output},{label:'Cached',value:a.usage.cached}].map(x=><div key={x.label}><dt className="text-xs text-muted-foreground">{x.label}</dt><dd className="mt-1 font-semibold tabular-nums">{number(x.value)}</dd></div>)}</dl>
      <div className="mt-5 flex flex-wrap gap-3 border-t pt-3 text-xs text-muted-foreground"><span>{number(a.usage.calls)} model calls</span><span>{number(a.usage.failed)} failed</span>{a.usage.unreported>0 && <span>{number(a.usage.unreported)} with incomplete token reports</span>}</div>
      {a.usage.lastModel && <div className="mt-2 break-words text-xs text-muted-foreground">Last model used: {a.usage.lastModel}</div>}
    </article>)}</div>
  </section>;
}