import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import { followupSearchSchema } from "@/lib/followup-search";
import { useCopy } from "@/lib/app-config";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Lock, MinusCircle, Send, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { getManagerPlanHistory, getTeamLearningStats, getManagerEscalations, sendBarrierToHR } from "@/lib/plan-screens.functions";
import { answerFollowup, logEvent } from "@/lib/huddle.functions";
import { FOLLOW_UP_QUESTIONS, canSendPulseNow, closeReadiness, isPulseOpen, pulseWindow } from "@/lib/lifecycle.rules";
import { closePulseNow, getPulseCount, sendPulseNow } from "@/lib/followup-actions.functions";
import { blocksQ, plansQ } from "@/lib/queries";
import { planNumber } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { TeamProgress, teamProgressQ } from "@/components/hu/TeamProgress";
import { FinancialImpactPanel } from "@/components/hu/FinancialImpactPanel";
import { Empty, Label, PageTitle, Panel, Pill, Stat, fmt, signed } from "@/components/hu/kit";

export const Route = createFileRoute("/_authenticated/followup")({
  validateSearch: zodValidator(followupSearchSchema),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Follow-up and Learning — HuddleUp" },
      { name: "description", content: "Track plan outcomes and which blocks are associated with better results." },
      { property: "og:title", content: "Follow-up and Learning — HuddleUp" },
      { property: "og:description", content: "Plan outcomes and block associations." },
    ],
  }),
  component: FollowUp,
});

function FollowUp() {
  const copy = useCopy();
  const { teamId, role } = useApp();
  const qc = useQueryClient();
  const { view } = Route.useSearch();
  const nav = useNavigate({ from: "/followup" });
  const past = view === "past";
  const setPast = (v: boolean) => void nav({ search: (prev) => ({ ...prev, view: v ? "past" : "current" }) });
  const plans = useQuery({queryKey:["manager-history",teamId],queryFn:()=>getManagerPlanHistory(),enabled:role==="Manager"});
  const escalations=useQuery({queryKey:["manager-escalations"],queryFn:()=>getManagerEscalations(),enabled:role==="Manager"});
  const { data: blocks } = useQuery(blocksQ);
  const effects = useQuery({ queryKey: ["effects"], queryFn: () => getTeamLearningStats(), enabled: role === "Manager" });
  const ev = useMutation({
    mutationFn: (v: { planId: string; blockId: string; type: "completed" | "followup_sent"; outcome?: "completed" | "partial" | "not_done"; unitsDone?: number }) => logEvent({ data: { ...v, role } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["plans", teamId] });
      qc.invalidateQueries({queryKey:["manager-history",teamId]});
      qc.invalidateQueries({ queryKey: ["effects"] });
      toast.success("Event recorded.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not record the event."),
  });
  const close = useMutation({
    mutationFn: (v: { planId: string; didWhatWeSaid: "yes" | "partly" | "no"; madeDifference: "yes" | "unsure" | "no" }) => answerFollowup({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["plans", teamId] });
      qc.invalidateQueries({queryKey:["manager-history",teamId]});
      qc.invalidateQueries({ queryKey: ["effects"] });
      toast.success("Follow-up answered — the plan is now completed.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not close the plan."),
  });
  const name = (id: string) => blocks?.find((b) => b.block_id === id)?.name ?? id;

  return (
    <div>
      <PageTitle title={copy("followup.title")} sub="Results are associations from synthetic data. They do not show that a block caused a change." />
      {role !== "HR" && (
        <>
        {(() => {
          const isClosed = (p: NonNullable<typeof plans.data>[number]) => p.is_simulated || p.plan_blocks.some(b=>b.block_id.startsWith("FUP_")) || ["completed","removed"].includes(p.status);
          const all = plans.data ?? [];
          const currentN = all.filter(p=>!isClosed(p)).length;
          const pastN = all.filter(isClosed).length;
          return <>
        <div className="mb-4 flex gap-2"><Button variant={!past?"default":"outline"} onClick={()=>setPast(false)}>Current plans ({currentN})</Button><Button variant={past?"default":"outline"} onClick={()=>setPast(true)}>Past plans ({pastN})</Button></div>
        <div className="space-y-5">
          {plans.data?.length === 0 && <Empty>No plans for this team yet.</Empty>}
          {plans.data && plans.data.length > 0 && !past && currentN === 0 && (
            <Empty>No current plans. Your team has {pastN} past plan{pastN === 1 ? "" : "s"}.{pastN > 0 && <> <Button size="sm" variant="outline" className="ml-2" onClick={()=>setPast(true)}>See past plans</Button></>}</Empty>
          )}
          {plans.data && plans.data.length > 0 && past && pastN === 0 && <Empty>No past plans yet.</Empty>}
          {plans.data?.filter(p=>{ const closed = isClosed(p); return past ? closed : !closed; }).map((p) => {
            const legacy = p.is_simulated || p.plan_blocks.some(b=>b.block_id.startsWith("FUP_"));
            const o = p.outcomes[0];
            const live = p.plan_blocks.filter((b) => b.decision !== "removed").sort((a, b) => a.position - b.position);
            return (
              <Panel key={p.plan_id} tint>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-primary">Plan #{planNumber(plans.data, p.plan_id) ?? p.plan_id}</span>
                  {p.is_simulated && <Pill>Simulated history</Pill>}<span className="text-xs text-muted-foreground">{new Date(p.created_at).toLocaleDateString()}</span>
                  <Pill tone="navy">{p.status.replace("_", " ")}</Pill>{legacy && !p.is_simulated && <Pill help="Created before Follow-up became a fixed step. Kept read-only for history.">Legacy · read-only</Pill>}
                </div>
                {role === "Manager" && ["accepted", "in_progress", "completed"].includes(p.status) && <TeamProgress planId={p.plan_id} readOnly={p.status === "completed" || legacy} />}
                {o ? [...p.outcomes].sort((a, b) => Number(a.window_days) - Number(b.window_days)).map((o) => (
                  <div key={o.outcome_id} className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-5">
                    <Stat label={`Baseline (n=${o.n_baseline})`} value={fmt(o.baseline, 2)} />
                    <Stat label={`Follow-up (n=${o.n_followup})`} value={fmt(o.followup, 2)} />
                    <Stat label="Delta" value={signed(o.delta)} tone={Number(o.delta) > 0 ? "up" : Number(o.delta) < 0 ? "down" : "flat"} />
                    <Stat label="Window" value={o.window_label ?? `${o.window_days} d`} />
                    <div><Label>Comparable</Label>{!o.comparable_flag && <p className="text-xs text-muted-foreground">Fewer than 5 answers, result hidden</p>}<div className="mt-2"><Pill tone={o.comparable_flag ? "ok" : "warn"}>{o.comparable_flag ? "Yes" : "No"}</Pill></div></div>
                  </div>
                )) : (
                  <p className="mt-3 text-sm text-muted-foreground">No follow-up result yet. Metric: {o === undefined ? "pending pulse" : ""}</p>
                )}
                <div className="mt-5 space-y-2">
                  {live.map((pb) => {
                    const id = pb.replaced_by_block_id ?? pb.block_id;
                    const result = pb.completion_status as "completed" | "partial" | "not_done" | null;
                    return (
                      <div key={pb.position} className="flex flex-wrap items-center gap-2 rounded-lg border bg-background px-3 py-2">
                        <span className="font-mono text-xs font-semibold text-primary">{id}</span>
                        <span className="flex-1 text-sm">{name(id)}</span>
                        <BlockResult planId={p.plan_id} blockId={id} result={result} planned={pb.units_planned ?? 1} done={pb.units_done} readOnly={p.is_simulated || live.some(b=>b.block_id.startsWith("FUP_")) || !["accepted","in_progress"].includes(p.status)} pending={ev.isPending} onSave={v=>ev.mutate(v)} />
                        {id === "RES_03" && <BarrierStep planId={p.plan_id} readOnly={p.is_simulated || live.some(b=>b.block_id.startsWith("FUP_")) || !["accepted","in_progress"].includes(p.status)} actions={escalations.data?.filter(a=>a.plan_id===p.plan_id) ?? []} />}

                      </div>
                    );
                  })}
                  {!live.some((pb) => (pb.replaced_by_block_id ?? pb.block_id).startsWith("FUP")) && (
                    <FollowUpStep plan={p} role={role} onSend={(planId) => ev.mutate({ planId, blockId: "FOLLOWUP", type: "followup_sent" })} onClose={(v) => close.mutate(v)} closing={close.isPending} />
                  )}
                </div>
              </Panel>
            );
          })}
        </div>
          </>;
        })()}
        </>
      )}
      {role === "Manager" && <FinancialImpactPanel />}
      <BlockAssociations effects={effects.data} name={name} />
    </div>
  );
}

type FollowUpPlan = {
  plan_id: string;
  status: string;
  focus_item: string | null;
  follow_up_date: string | null;
  events: { event_type: string; event_code: string | null }[];
  plan_followups: { baseline_score: number | null; delta: number | null; reference_wave_id: string | null; reference_wave_score: number | null; did_what_we_said: string | null; made_difference: string | null; pulse_score: number | null; n_pulse: number | null; comparable: boolean } | null;
};

/** Fixed Follow-up system step: pulse controls, closing conditions, the two closing questions and the final answers. */
function FollowUpStep({ plan: p, role, onClose, closing }: {
  plan: FollowUpPlan & { plan_blocks: { decision: string; completion_status: string | null }[] };
  role: string;
  onSend?: (planId: string) => void;
  onClose: (v: { planId: string; didWhatWeSaid: "yes" | "partly" | "no"; madeDifference: "yes" | "unsure" | "no" }) => void;
  closing: boolean;
}) {
  const qc = useQueryClient();
  const [did, setDid] = useState<"yes" | "partly" | "no" | null>(null);
  const [diff, setDiff] = useState<"yes" | "unsure" | "no" | null>(null);
  const fu = p.plan_followups;
  const today = new Date().toISOString().slice(0, 10);
  const open = !fu && p.status === "in_progress" && !!p.follow_up_date && p.follow_up_date <= today && isPulseOpen(p.follow_up_date, today);
  const closes = p.follow_up_date ? pulseWindow(p.follow_up_date).closes : null;
  const answered = !!fu?.did_what_we_said;
  const isMgr = role === "Manager";
  const results = p.plan_blocks.filter(b => b.decision !== "removed").map(b => b.completion_status);
  const progress = useQuery({ ...teamProgressQ, enabled: isMgr });
  const membersPending = progress.data?.plans[p.plan_id]?.rows.filter(r => r.progress < 1).length ?? 0;
  const ready = closeReadiness({ status: p.status, blockResults: results, pulseClosed: !!fu, membersPending });
  const count = useQuery({ queryKey: ["pulse-count", p.plan_id], queryFn: () => getPulseCount({ data: { planId: p.plan_id } }), enabled: isMgr && open, refetchInterval: 15000 });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["manager-history"] }); qc.invalidateQueries({ queryKey: ["pulse-count", p.plan_id] }); };
  const send = useMutation({ mutationFn: () => sendPulseNow({ data: { planId: p.plan_id } }), onSuccess: (r) => { refresh(); toast.success(`Pulse open — ${r.notified} member${r.notified === 1 ? "" : "s"} notified.`); }, onError: (e) => toast.error(e instanceof Error ? e.message : "Could not send the pulse.") });
  const shut = useMutation({ mutationFn: () => closePulseNow({ data: { planId: p.plan_id } }), onSuccess: () => { refresh(); toast.success("Pulse closed. Now answer the two questions to close the plan."); }, onError: (e) => toast.error(e instanceof Error ? e.message : "Could not close the pulse.") });
  const canSend = isMgr && canSendPulseNow({ status: p.status, blockResults: results, hasFollowup: !!fu }) && !open;
  const canAnswer = isMgr && ready.canClose && !answered;
  return (
    <div className="rounded-2xl border border-dashed bg-background p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs font-semibold text-primary">FOLLOW-UP</span>
        <span className="flex-1 text-sm">Team pulse · {p.focus_item} is re-asked{p.follow_up_date ? ` · scheduled ${p.follow_up_date}` : ""}</span>
        <Pill tone="navy" help="Follow-up is a fixed system step, not a block. It is never ranked, replaced or costed, and it produces the plan's outcome.">System step</Pill>
        {canSend && <Button size="sm" disabled={send.isPending} onClick={() => send.mutate()} help="Opens the one-question pulse today and notifies every team member."><Send /> Send pulse now</Button>}
        {open && isMgr && <Button size="sm" variant="outline" disabled={shut.isPending} onClick={() => shut.mutate()} help="Stops collecting answers now and stores the team average (hidden if fewer than 5 answered)."><Lock /> Close pulse now</Button>}
      </div>
      {open && <p className="mt-2 text-xs text-muted-foreground">Pulse is open until {closes}{count.data ? ` · ${count.data.answers} answer${count.data.answers === 1 ? "" : "s"} so far` : ""}. At least 5 answers are needed to show a result.</p>}
      {fu && (
        <p className="mt-2 text-xs text-muted-foreground">
          Pulse closed{fu.n_pulse !== null ? ` · ${fu.n_pulse} answers` : ""}{fu.comparable && fu.pulse_score !== null ? ` · team pulse ${fmt(fu.pulse_score, 2)}` : " · Fewer than 5 answers, result hidden"}.
        </p>
      )}
      {fu && fu.comparable && <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5"><Stat label="Baseline" value={fmt(fu.baseline_score,2)} /><Stat label="Pulse score" value={fmt(fu.pulse_score,2)} /><Stat label="Answers" value={String(fu.n_pulse ?? 0)} /><Stat label="Change" value={signed(fu.delta)} /><Stat label={`Reference survey ${fu.reference_wave_id ?? ""}`} value={fmt(fu.reference_wave_score,2)} /></div>}
      {!answered && isMgr && ["accepted", "in_progress"].includes(p.status) && (
        <div className="mt-3 rounded-xl bg-secondary/60 p-3">
          <Label>Before you close this plan</Label>
          <ul className="mt-2 space-y-1.5">
            {ready.checks.map(c => (
              <li key={c.id} className="flex items-center gap-2 text-sm">
                {c.ok ? <CheckCircle2 className="size-4 text-primary" /> : c.blocking ? <XCircle className="size-4 text-destructive" /> : <AlertTriangle className="size-4 text-peach-foreground" />}
                <span className={c.ok ? "" : "font-medium"}>{c.label}</span>
                {!c.blocking && !c.ok && <span className="text-xs text-muted-foreground">— you can still close; send them a reminder below</span>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Once closed, the plan is read-only: members can no longer mark activities and conversations stay saved for reference.</p>
        </div>
      )}
      {answered ? (
        <p className="mt-2 text-xs text-muted-foreground">“{FOLLOW_UP_QUESTIONS[0]}” — <strong>{fu!.did_what_we_said}</strong> · “{FOLLOW_UP_QUESTIONS[1]}” — <strong>{fu!.made_difference}</strong></p>
      ) : canAnswer ? (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="mr-1 font-semibold">{FOLLOW_UP_QUESTIONS[0]}</span>
            {(["yes", "partly", "no"] as const).map((v) => <Button key={v} size="sm" variant={did === v ? "default" : "outline"} onClick={() => setDid(v)}>{v.charAt(0).toUpperCase()+v.slice(1)}</Button>)}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="mr-1 font-semibold">{FOLLOW_UP_QUESTIONS[1]}</span>
            {(["yes", "unsure", "no"] as const).map((v) => <Button key={v} size="sm" variant={diff === v ? "default" : "outline"} onClick={() => setDiff(v)}>{v === "unsure" ? "Not sure" : v.charAt(0).toUpperCase()+v.slice(1)}</Button>)}
          </div>
          <Button size="sm" disabled={!did || !diff || closing} onClick={() => did && diff && (membersPending === 0 || window.confirm(`${membersPending} member(s) still have pending activities. Close the plan anyway? They won't be able to finish afterwards.`)) && onClose({ planId: p.plan_id, didWhatWeSaid: did, madeDifference: diff })}><Lock /> Close plan with these answers</Button>
        </div>
      ) : !isMgr || answered ? null : (
        <p className="mt-2 text-xs text-muted-foreground">Then answer two questions: “{FOLLOW_UP_QUESTIONS[0]}” and “{FOLLOW_UP_QUESTIONS[1]}”.</p>
      )}
    </div>
  );
}

/** Block associations table (real + simulated history from the learning stats view). */
function BlockAssociations({ effects, name }: { effects: Awaited<ReturnType<typeof getTeamLearningStats>> | undefined; name: (id: string) => string }) {
  return (
    <Panel className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>Block learning · team focus items</Label>
        <span className="text-xs text-muted-foreground">Association, not proof.</span>
      </div>
      <div className="overflow-x-auto"><table className="mt-3 w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
            <th className="py-2">Block</th><th>Focus</th><th className="text-right">Recommended</th><th className="text-right">Accepted</th><th className="text-right">Completion</th><th className="text-right">Outcomes</th><th className="text-right">Average change</th>
          </tr>
        </thead>
        <tbody>
          {effects?.map((e) => (
            <tr key={`${e.block_id}:${e.focus_item}`} className="border-b last:border-0">
              <td className="py-2"><span className="font-mono font-semibold">{e.block_id}</span> {name(e.block_id ?? "")}</td>
              <td>{e.focus_item}</td><td className="text-right">{e.times_recommended}</td><td className="text-right">{e.times_accepted}</td><td className="text-right">{e.completion_rate===null ? "—" : `${Math.round(e.completion_rate*100)}%`}</td><td className="text-right">{e.outcomes}</td><td className="text-right">{e.avg_change===null ? "—" : signed(e.avg_change)}<Pill className="ml-2" tone={e.evidence_level==="consistent"?"ok":e.evidence_level==="too_early"||e.evidence_level==="no_results"?"warn":"soft"}>{e.evidence_pill}</Pill></td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </Panel>
  );
}

function BlockResult({planId,blockId,result,planned,done,readOnly,pending,onSave}:{planId:string;blockId:string;result:string|null;planned:number;done:number|null;readOnly:boolean;pending:boolean;onSave:(v:{planId:string;blockId:string;type:"completed";outcome:"completed"|"partial"|"not_done";unitsDone:number})=>void}) {
 const [units,setUnits]=useState(done??planned);
 return <div className="flex flex-wrap items-center gap-2">{result && <Pill>{result==="partial"?"Partly done":result==="not_done"?"Not done":"Completed"}</Pill>}<span className="text-xs text-muted-foreground">{done ?? 0}/{planned} units</span>{!readOnly && <><Input type="number" min={0} max={planned} aria-label={`Units done ${blockId}`} className="w-20" value={units} onChange={e=>setUnits(Math.max(0,Math.min(planned,Number(e.target.value))))} />{(["completed","partial","not_done"] as const).map(v=><Button key={v} variant="outline" size="sm" disabled={pending} onClick={()=>onSave({planId,blockId,type:"completed",outcome:v,unitsDone:v==="not_done"?0:v==="completed"?planned:units})}>{v==="completed"?"Completed":v==="partial"?"Partly done":"Not done"}</Button>)}</>}</div>;
}
function BarrierStep({planId,readOnly,actions}:{planId:string;readOnly:boolean;actions:Awaited<ReturnType<typeof getManagerEscalations>>}) {
 const qc=useQueryClient(); const [item,setItem]=useState(""); const [sort,setSort]=useState("team");
 const send=useMutation({mutationFn:()=>sendBarrierToHR({data:{planId,item}}),onSuccess:()=>{setItem("");void qc.invalidateQueries({queryKey:["manager-escalations"]});toast.success("Barrier sent to HR");},onError:e=>toast.error(e.message)});
 return <div className="w-full space-y-2 border-t pt-2">{!readOnly && <><Textarea aria-label="Barrier item" placeholder="Barrier to resolve" value={item} onChange={e=>setItem(e.target.value)} /><label className="text-xs">Who can fix it?<select aria-label="Barrier responsibility" className="ml-2 rounded border bg-background p-2" value={sort} onChange={e=>setSort(e.target.value)}><option value="team">Team can fix it</option><option value="leadership">Leadership must fix it</option></select></label>{sort==="leadership" && <Button size="sm" disabled={!item.trim()||send.isPending} onClick={()=>send.mutate()}>Send to HR</Button>}</>}{actions.map(a=><div key={a.id} className="text-xs"><p className="font-semibold">{a.item}</p><p><strong>{a.status}</strong>{a.reason && ` · ${a.reason}`}{a.answeredAt && ` · ${new Date(a.answeredAt).toLocaleDateString()}`}</p></div>)}</div>;
}
