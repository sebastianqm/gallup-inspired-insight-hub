import { createFileRoute } from "@tanstack/react-router";
import { useMutation,useQuery } from "@tanstack/react-query";
import {useState} from 'react';
import { CheckCircle2, Play, XCircle,Loader2 } from "lucide-react";
import { runAgentChecks, runChecks } from "@/lib/huddle.functions";
import { Button } from "@/components/ui/button";
import { Empty, PageTitle, Panel, Pill } from "@/components/hu/kit";
import {getCheckProgress} from '@/lib/checks.functions';
import {CoachDiagnostics} from '@/components/hu/CoachDiagnostics';
import { AgentRouteMap } from '@/components/hu/AgentRouteMap';
import { JourneyAgentMap, type UsageRow } from '@/components/hu/JourneyAgentMap';
import { journeyQ } from '@/lib/admin.queries';
import { repairAgents } from '@/lib/agent-repair.functions';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import {useApp} from '@/lib/app-state';
import {cn} from '@/lib/utils';

export const Route = createFileRoute("/_authenticated/tests")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "System Checks — HuddleUp" },
      { name: "description", content: "Live checks for the engine and the four AI agents: routing, data, evidence and coaching." },
      { property: "og:title", content: "System Checks — HuddleUp" },
      { property: "og:description", content: "Engine and agent checks for HuddleUp." },
    ],
  }),
  component: Tests,
});

type Check = { name: string; pass: boolean; detail: string };
const SUITES = [
  { id: "engine", label: "Engine and privacy", sub: "Signal, suppression, plan size, validators, replace options, rebuild from trace." },
  { id: "orchestrator", label: "Agent 1 · Orchestrator", sub: "9 routing cases, each linked to its trace." },
  { id: "data", label: "Agent 2 · Data", sub: "Number matches the view, private data refused, team scope." },
  { id: "evidence", label: "Agent 3 · Evidence", sub: "Plan cards in order, no-evidence, low data, suppressed team, new action." },
  { id: "coach", label: "Agent 4 · Coach", sub: "Prepare, follow-up, other block, HR escalation, block change, turn limit." },
] as const;

function Suite({ id, label, sub }: { id: (typeof SUITES)[number]["id"]; label: string; sub: string }) {
  const [runId,setRunId]=useState<string|null>(null);
  const progress=useQuery({queryKey:['check-progress',runId],queryFn:()=>runId?getCheckProgress({data:{runId}}):Promise.resolve([]),enabled:!!runId,refetchInterval:1000});
  const run = useMutation<Check[],Error,string>({ mutationFn: (runId) => (id === "engine" ? runChecks({data:{runId}}) : runAgentChecks({ data: { suite: id,runId } })),onSettled:()=>progress.refetch() });
  const passed = run.data?.filter((c) => c.pass).length ?? 0;
  return (
    <Panel tint>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-bold">{label}</div>
          <div className="text-xs text-muted-foreground">{sub}</div>
        </div>
        <div className="flex items-center gap-2">
          {run.data && <Pill tone={passed === run.data.length ? "ok" : "bad"}>{passed} of {run.data.length} passed</Pill>}
          <Button help={id === "engine" ? "Run deterministic engine and privacy checks without AI calls." : "Run live checks for this agent. AI calls consume credits and may take about a minute."} size="sm" onClick={() => {const next=crypto.randomUUID();setRunId(next);run.mutate(next);}} disabled={run.isPending}><Play /> {run.isPending ? "Running…" : "Run"}</Button>
        </div>
      </div>
      {run.error && <div className="mt-3"><Empty>{run.error.message}</Empty></div>}
      {progress.error&&<p className="mt-3 text-sm text-destructive">Progress unavailable: {progress.error.message}</p>}
      {run.isPending&&!progress.data?.length&&<p className="mt-3 text-sm text-muted-foreground">Awaiting the first confirmed check step…</p>}
      {!!progress.data?.length&&<ol className="mt-5 space-y-3" aria-live="polite">{progress.data.map(s=><li key={s.id} className={cn('rounded-lg border p-4',s.status==='running'&&run.isPending?'border-primary bg-primary/10 ring-2 ring-primary/20':'bg-background',s.status==='failed'&&'border-destructive/40')}><div className="flex items-center gap-2 text-sm font-bold">{s.status==='running'&&run.isPending?<Loader2 className="size-4 text-primary motion-safe:animate-spin"/>:s.status==='passed'?<CheckCircle2 className="size-4 text-success"/>:<XCircle className="size-4 text-destructive"/>}<span className="min-w-0 break-words">{s.position+1}. {s.name.replace(/^\d+\.\s*/,'')}</span><span className="ml-auto shrink-0 text-xs text-muted-foreground">{s.status==='running'&&!run.isPending?'Interrupted':s.status}</span></div><p className="mt-2 text-xs text-muted-foreground">{s.description}</p>{s.detail&&<pre className="mt-2 whitespace-pre-wrap break-words text-xs">{s.detail}</pre>}<p className="mt-2 text-xs text-muted-foreground">Started {new Date(s.started_at).toLocaleTimeString()}{s.finished_at?` · ${((Date.parse(s.finished_at)-Date.parse(s.started_at))/1000).toFixed(1)}s`:''}</p></li>)}</ol>}
      <div className="mt-3 space-y-1.5">
        {(!progress.data?.length?run.data??[]:[]).map((c) => (
          <div key={c.name} className="flex items-start gap-2.5 rounded-md bg-background p-2">
            {c.pass ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
            <div className="min-w-0">
              <div className="text-sm font-semibold">{c.name}</div>
              <div className="break-words font-mono text-xs text-muted-foreground">{c.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Tests() {
  const {role}=useApp();
  return (
    <div>
      <PageTitle title="System Checks" sub="Live agent checks, confirmed step details and browser incidents." />
      {role==='Developer'?<LiveMap/>:<AgentRouteMap />}
      {role==='Developer'&&<CoachDiagnostics/>}
      <div className="space-y-4">{SUITES.map((s) => <Suite key={s.id} {...s} />)}</div>
    </div>
  );
}

/** Same live map as User journeys, plus automatic repair: a failing agent is re-tested (assigned connection, Azure backup) and the result shown. */
function LiveMap() {
  const qc=useQueryClient();
  const {data}=useQuery(journeyQ);
  const repair=useServerFn(repairAgents);
  const fix=useMutation({mutationFn:()=>repair(),onSettled:()=>qc.invalidateQueries({queryKey:journeyQ.queryKey})});
  const usage=(data?.usage??[]) as unknown as UsageRow[];
  const failing=['orchestrator','data','evidence','coach'].filter(a=>usage.find(u=>u.agent===a&&u.status!=='running')?.status==='failed');
  const tried=useRef(false);
  useEffect(()=>{if(data&&failing.length&&!tried.current&&!fix.isPending){tried.current=true;fix.mutate();}},[data,failing.length,fix]);
  const names=Object.fromEntries((data?.users??[]).map(u=>[u.id,u.fullName]));
  const label:Record<string,string>={orchestrator:'Orchestrator',data:'Data agent',evidence:'Evidence',coach:'Coach'};
  return <div className="mb-8">
    <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
      <div className="min-w-0 flex-1 text-sm">{fix.isPending?<span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin"/>Testing the agents and repairing what fails (Azure is the backup)…</span>
        :fix.data?<div className="space-y-1">{fix.data.map(r=><div key={r.agent} className="flex items-start gap-2">{r.ok?<CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success"/>:<XCircle className="mt-0.5 size-4 shrink-0 text-destructive"/>}<span><b>{label[r.agent]}</b> · {r.ok?'Working':`Still failing: ${r.reason}`}</span></div>)}</div>
        :fix.error?<span className="text-destructive">Repair could not run: {fix.error.message}</span>
        :failing.length?<span>{failing.map(a=>label[a]).join(', ')} failing now.</span>:<span className="text-muted-foreground">All agents working. A failure here is tested and repaired automatically.</span>}</div>
      <Button size="sm" variant="outline" onClick={()=>fix.mutate()} disabled={fix.isPending} help="Send one tiny request to each agent; if its connection fails, Azure takes over.">Test and repair</Button>
    </div>
    <JourneyAgentMap usage={usage} names={names}/>
  </div>;
}
