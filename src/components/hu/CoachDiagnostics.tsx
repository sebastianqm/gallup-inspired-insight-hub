import {Component,useEffect,useState,type ReactNode} from 'react';
import {useQuery} from '@tanstack/react-query';
import {AlertTriangle,CheckCircle2,Loader2,Play,RefreshCw,XCircle} from 'lucide-react';
import {getBrowserErrors} from '@/lib/checks.functions';
import {scrollChatEnd} from '@/lib/chat-scroll';
import {Button} from '@/components/ui/button';
import {Pill} from './kit';
import {cn} from '@/lib/utils';

class ReproductionBoundary extends Component<{children:ReactNode;onError:(message:string)=>void},{failed:boolean}> {
  override state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  override componentDidCatch(error:Error){this.props.onError(error.message);}
  override render(){return this.state.failed?null:this.props.children;}
}
function ScrollFixture({legacy}:{legacy:boolean}) {
  useEffect(()=>{
    const target={scrollIntoView:()=>42};
    if(legacy)return target.scrollIntoView() as unknown as ()=>void;
    scrollChatEnd(target);
    return undefined;
  },[legacy]);
  return null;
}
export function CoachDiagnostics(){
  const errors=useQuery({queryKey:['browser-errors'],queryFn:()=>getBrowserErrors(),refetchInterval:10000});
  const [probe,setProbe]=useState<'idle'|'legacy-mount'|'legacy-unmount'|'fixed-mount'|'fixed-unmount'|'done'>('idle');
  const [legacyError,setLegacyError]=useState<string|null>(null);
  const [fixedError,setFixedError]=useState<string|null>(null);
  const [key,setKey]=useState(0);
  useEffect(()=>{
    if(!['legacy-mount','fixed-mount','legacy-unmount','fixed-unmount'].includes(probe))return;
    // Advance only after this fixture has committed its actual mount/unmount.
    const frame=requestAnimationFrame(()=>setProbe(p=>p==='legacy-mount'?'legacy-unmount':p==='legacy-unmount'?'fixed-mount':p==='fixed-mount'?'fixed-unmount':'done'));
    return ()=>cancelAnimationFrame(frame);
  },[probe]);
  const busy=probe!=='idle'&&probe!=='done';
  return <section className="mb-8 space-y-5 border-y py-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Coach · browser diagnostics</h2><p className="mt-1 text-sm text-muted-foreground">Browser incidents and agent results are separate. A passing agent check does not establish that the conversation screen is error-free.</p></div><Button variant="outline" size="icon" aria-label="Refresh browser incidents" onClick={()=>void errors.refetch()}><RefreshCw/></Button></div>
    {errors.isPending&&<p className="text-sm text-muted-foreground">Loading recorded incidents…</p>}
    {errors.error&&<p className="text-sm text-destructive">{errors.error.message}</p>}
    {errors.data?.length===0&&<p className="text-sm text-muted-foreground">No durable browser reports recorded yet. Older worker-log incidents are not imported; this is not a health pass.</p>}
    <div className="max-h-72 space-y-2 overflow-auto">{errors.data?.map(e=><details key={e.id} className="rounded-lg border border-destructive/30 bg-background p-3"><summary className="cursor-pointer text-sm font-semibold"><AlertTriangle className="mr-2 inline size-4 text-destructive"/>{e.message} · {e.path} · {e.browser}</summary><div className="mt-2 space-y-1 text-xs text-muted-foreground"><p>{new Date(e.created_at).toLocaleString()} · {e.source} · {e.source==='diagnostic_fixture'?'Diagnostic fixture · not a user incident':'Unverified browser report'}</p><pre className="whitespace-pre-wrap break-all">{e.frames||'No retained stack frames'}</pre><p>Incident {e.id}</p></div></details>)}</div>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">Known regression · scroll cleanup</h3><p className="mt-1 text-xs text-muted-foreground">Isolated fixture: the historical effect returns a non-function value; the current scroll handler discards it. No agent calls.</p></div><Button disabled={busy} onClick={()=>{setLegacyError(null);setFixedError(null);setKey(k=>k+1);setProbe('legacy-mount');}}><Play/>{busy?'Checking…':'Reproduce cleanup error'}</Button></div>
    {probe!=='idle'&&<ol className="grid gap-3 sm:grid-cols-2">{[{label:'Historical effect · isolated reproduction',active:probe.startsWith('legacy'),done:!probe.startsWith('legacy'),pass:!!legacyError,detail:legacyError?`Expected failure reproduced: ${legacyError}`:'Mount and unmount with scroll returning 42.'},{label:'Current scroll effect · regression check',active:probe.startsWith('fixed'),done:probe==='done',pass:!fixedError,detail:fixedError??'Current production scroll handler mounts and unmounts without registering a cleanup value.'}].map((s,i)=><li key={i} className={cn('rounded-lg border p-4',s.active?'border-primary bg-primary/10 ring-2 ring-primary/20':'bg-background')}><div className="flex items-center gap-2 text-sm font-bold">{s.active?<Loader2 className="size-4 motion-safe:animate-spin"/>:s.done?s.pass?<CheckCircle2 className="size-4 text-success"/>:<XCircle className="size-4 text-destructive"/>:<span className="size-4 rounded-full border"/>}{s.label}</div><p className="mt-2 break-words text-xs text-muted-foreground">{s.detail}</p></li>)}</ol>}
    {probe==='done'&&<Pill tone={legacyError&&!fixedError?'ok':'bad'}>{legacyError&&!fixedError?'Known failure reproduced · current handler passed':'Reproduction or regression check failed'}</Pill>}
    <ReproductionBoundary key={`legacy-${key}`} onError={setLegacyError}>{probe==='legacy-mount'&&<ScrollFixture legacy/>}</ReproductionBoundary>
    <ReproductionBoundary key={`fixed-${key}`} onError={setFixedError}>{probe==='fixed-mount'&&<ScrollFixture legacy={false}/>}</ReproductionBoundary>
  </section>;
}