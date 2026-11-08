import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {useServerFn} from '@tanstack/react-start';
import {BrainCircuit,Play,RefreshCw} from 'lucide-react';
import {getConnectionLearning,processPendingConnectionLearning,resumeConnectionLearning} from '@/lib/block-connections.functions';
import {Button} from '@/components/ui/button';
import {Pill} from './kit';

export function ConnectionLearning({names}:{names:Map<string,string>}){
 const read=useServerFn(getConnectionLearning),process=useServerFn(processPendingConnectionLearning),resume=useServerFn(resumeConnectionLearning),qc=useQueryClient();
 const query=useQuery({queryKey:['connection-learning'],queryFn:()=>read(),refetchInterval:10000});
 const refresh=()=>qc.invalidateQueries({queryKey:['connection-learning']});
 const run=useMutation({mutationFn:()=>process(),onSettled:refresh});
 const restart=useMutation({mutationFn:()=>resume(),onSettled:refresh});
 const suggestions=query.data?.events.filter(e=>e.kind==='suggested')??[];
 return <section className="mt-8 border-t pt-7">
  <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-display text-xl font-bold"><BrainCircuit className="size-5"/>Block agent · Connection learning</h2><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Refresh learning history" onClick={()=>void refresh()}><RefreshCw/></Button><Button variant="outline" size="sm" disabled={run.isPending||query.data?.control?.paused===true} onClick={()=>run.mutate()}><Play/>{run.isPending?'Reviewing…':'Process next queued review'}</Button></div></div>
  {query.error&&<p role="alert" className="text-sm text-destructive">{query.error.message}</p>}
  {run.error&&<p role="alert" className="text-sm text-destructive">{run.error.message}</p>}
  {query.data?.control?.paused&&<div className="mb-5 flex flex-wrap items-center gap-3 rounded-lg border border-destructive p-4"><p className="flex-1 text-sm">{query.data.control.pause_reason}</p><Button variant="outline" onClick={()=>restart.mutate()} disabled={restart.isPending}>Resume future reviews</Button></div>}
  <div className="grid gap-8 lg:grid-cols-2"><div><h3 className="mb-3 font-semibold">Recent reviews</h3>{!query.data?.jobs.length&&<p className="text-sm text-muted-foreground">No plans have completed since learning was enabled.</p>}{query.data?.jobs.map(j=><div key={j.id} className="border-b py-4"><div className="flex items-center gap-2 text-sm"><Pill tone={j.status==='completed'?'ok':j.status==='failed'?'bad':'soft'}>{j.status}</Pill><span>{j.cause==='completion'?'Plan completed':'Historical outcome received'}</span>{j.is_simulated&&<Pill>Simulated history</Pill>}</div><p className="mt-2 text-xs text-muted-foreground">{new Date(j.created_at).toLocaleString()}</p>{j.result?.measurement_pending&&<Pill>Current measurement pending</Pill>}{j.result?.summary&&<p className="mt-2 text-sm">{String(j.result.summary)}</p>}{j.error&&<p className="mt-2 text-sm text-destructive">{j.error}</p>}</div>)}</div>
  <div><h3 className="mb-3 font-semibold">New connection suggestions</h3>{!suggestions.length&&<p className="text-sm text-muted-foreground">No new suggestions recorded.</p>}{suggestions.map(e=><article key={e.id} className="border-b py-4"><Pill tone="lavender">Suggested · not in Action Graph</Pill><h4 className="mt-2 font-semibold">{names.get(e.from_block_id)??e.from_block_id} → {names.get(e.to_block_id)??e.to_block_id}</h4><p className="mt-2 text-sm">{e.reason}</p><p className="mt-2 text-xs text-muted-foreground">{e.snapshot&&typeof e.snapshot==='object'&&!Array.isArray(e.snapshot)?String(e.snapshot['limitation']??''):''}</p><p className="mt-2 text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString()} · {Array.isArray(e.evidence_refs)?e.evidence_refs.join(', '):''}</p></article>)}</div></div>
  <details className="mt-7"><summary className="cursor-pointer font-semibold">Connection history · {query.data?.events.length??0} recent events</summary><div className="mt-3 divide-y">{query.data?.events.map(e=><div className="py-3 text-sm" key={e.id}><div className="flex flex-wrap items-center gap-2"><Pill>{e.kind}</Pill>{e.is_simulated&&<Pill>Simulated history</Pill>}<b>{names.get(e.from_block_id)??e.from_block_id} → {names.get(e.to_block_id)??e.to_block_id}</b><span className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString()}</span></div><p className="mt-2 text-muted-foreground">{e.reason}</p></div>)}</div></details>
 </section>;
}