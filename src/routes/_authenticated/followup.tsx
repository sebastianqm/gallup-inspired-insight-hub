import { createFileRoute } from "@tanstack/react-router";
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
import { blocksQ, itemsQ, plansQ } from "@/lib/queries";
import { planNumber } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { TeamProgress, teamProgressQ } from "@/components/hu/TeamProgress";
import { FinancialImpactPanel } from "@/components/hu/FinancialImpactPanel";
import { Empty, Label, PageTitle, Panel, Pill, Stat, fmt, signed } from "@/components/hu/kit";

export const Route = createFileRoute("/_authenticated/followup")({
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
  const [past,setPast] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const plans = useQuery({queryKey:["manager-history",teamId],queryFn:()=>getManagerPlanHistory(),enabled:role==="Manager"});
  const escalations=useQuery({queryKey:["manager-escalations"],queryFn:()=>getManagerEscalations(),enabled:role==="Manager"});
  const { data: blocks } = useQuery(blocksQ);
  const { data: items } = useQuery(itemsQ);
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

  const isLegacy = (p: NonNullable<typeof plans.data>[number]) => p.is_simulated || p.plan_blocks.some((b) => b.block_id.startsWith("FUP_"));
  const isClosed = (p: NonNullable<typeof plans.data>[number]) => ["completed", "removed"].includes(p.status) || isLegacy(p);
  const current = (plans.data ?? []).filter((p) => !isClosed(p));
  const pastPlans = (plans.data ?? []).filter((p) => isClosed(p));
  const shown = past ? pastPlans : current;
  const today = new Date().toISOString().slice(0, 10);
  const liveOf = (p: NonNullable<typeof plans.data>[number]) => p.plan_blocks.filter((b) => b.decision !== "removed").sort((a, b) => a.position - b.position);
  const doneOf = (p: NonNullable<typeof plans.data>[number]) => liveOf(p).filter((b) => b.completion_status).length;
  const allActs = current.reduce((n, p) => n + liveOf(p).length, 0);
  const allDone = current.reduce((n, p) => n + doneOf(p), 0);
  const pulseDue = current.filter((p) => !p.plan_followups && !!p.follow_up_date && p.follow_up_date <= today).length;
  const selP = shown.find((p) => p.plan_id === selId) ?? shown[0];
  const label = (id: string | null) => (id ? items?.find((i) => i.item_id === id)?.short_label ?? id : "");

  return (
    <div className="space-y-6">
      <PageTitle title={copy("followup.title")} sub="See what your team is doing, check the result, and close each plan." />
      {role !== "HR" && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Summary label="Active plans" value={String(current.length)} />
            <Summary label="Activities done" value={allActs ? `${allDone}/${allActs}` : "—"} pct={allActs ? allDone / allActs : null} />
            <Summary label="Pulses due" value={String(pulseDue)} hint={pulseDue ? "Ready to measure" : "Nothing due"} />
            <Summary label="Closed plans" value={String(pastPlans.length)} />
          </div>

          <div className="inline-flex rounded-full border bg-card p-1" role="tablist">
            {([[false, `Current · ${current.length}`], [true, `Past · ${pastPlans.length}`]] as const).map(([v, t]) => (
              <button key={t} role="tab" aria-selected={past === v} type="button" onClick={() => setPast(v)} className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${past === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{t}</button>
            ))}
          </div>

          {plans.isPending && <div className="h-96 animate-pulse rounded-3xl bg-muted" />}
          {plans.data && shown.length === 0 && <Empty>{past ? "No closed plans yet." : "No plan running. Start one from Home."}</Empty>}
          {shown.length > 0 && (
          <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
            <nav aria-label="Plans" className="space-y-2 lg:sticky lg:top-4">
              {shown.map((p) => {
                const live = liveOf(p); const d = doneOf(p); const pct = live.length ? d / live.length : 0;
                const on = (selP?.plan_id) === p.plan_id;
                const nm = nextMove(p, live.length, d, today);
                return (
                  <button key={p.plan_id} type="button" onClick={() => setSelId(p.plan_id)} aria-current={on} className={`grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border p-3 text-left transition ${on ? "border-primary bg-primary text-primary-foreground shadow-[var(--shadow-card)]" : "bg-card hover:bg-muted"}`}>
                    <Ring pct={pct} on={on} />
                    <span className="min-w-0">
                      <span className={`block text-[11px] font-semibold ${on ? "text-primary-foreground/75" : "text-muted-foreground"}`}>Plan #{planNumber(plans.data, p.plan_id) ?? p.plan_id} · {p.focus_item}</span>
                      <span className="block truncate font-display text-base font-bold">{label(p.focus_item)}</span>
                      <span className={`block truncate text-xs ${on ? "text-primary-foreground/85" : "text-muted-foreground"}`}>→ {nm.short}</span>
                    </span>
                  </button>
                );
              })}
            </nav>
          <div className="min-w-0">
            {(selP ? [selP] : []).map((p) => {
              const legacy = isLegacy(p);
              const live = liveOf(p);
              const done = doneOf(p);
              const ro = legacy || !["accepted", "in_progress"].includes(p.status);
              const stage = p.status === "completed" ? 3 : p.plan_followups ? 2 : done === live.length && live.length ? 1 : 0;
              const steps = ["Do the activities", "Measure with a pulse", "Close the plan"];
              return (
                <section key={p.plan_id} className="overflow-hidden rounded-3xl border bg-card shadow-[var(--shadow-card)]">
                  <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b bg-secondary/40 p-5 sm:p-6">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-muted-foreground">Plan #{planNumber(plans.data, p.plan_id) ?? p.plan_id} · started {new Date(p.created_at).toLocaleDateString()}</p>
                      <h2 className="mt-1 truncate font-display text-2xl font-bold">{p.focus_item} · {label(p.focus_item)}</h2>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Pill tone="navy">{p.status.replace("_", " ")}</Pill>
                      {p.is_simulated && <Pill>Simulated history</Pill>}
                      {legacy && !p.is_simulated && <Pill help="Created before Follow-up became a fixed step. Kept read-only for history.">Read-only</Pill>}
                    </div>
                    <ol className="col-span-2 mt-2 grid grid-cols-3 gap-2" aria-label="Plan steps">
                      {steps.map((t, i) => (
                        <li key={t} className="min-w-0">
                          <div className={`h-1.5 rounded-full ${i < stage ? "bg-primary" : i === stage ? "bg-primary/40" : "bg-muted"}`} />
                          <p className={`mt-1.5 truncate text-xs font-semibold ${i === stage ? "text-foreground" : "text-muted-foreground"}`}>{i < stage ? "✓ " : `${i + 1}. `}{t}</p>
                        </li>
                      ))}
                    </ol>
                  </header>
                  {(() => { const nm = nextMove(p, live.length, done, today); return (
                    <div className="grid gap-4 border-b p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-6">
                      <div className="min-w-0">
                        <p className="text-xs font-bold uppercase tracking-wider text-primary">Your next move</p>
                        <p className="mt-1 font-display text-xl font-bold leading-snug">{nm.title}</p>
                        <p className="mt-1 text-sm text-muted-foreground">{nm.why}</p>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <MiniFig label="Activities" value={`${done}/${live.length}`} />
                        <MiniFig label="Pulse" value={p.plan_followups ? "Done" : p.follow_up_date ? new Date(p.follow_up_date + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—"} />
                        <MiniFig label="Change" value={p.plan_followups?.comparable && p.plan_followups.delta != null ? signed(p.plan_followups.delta) : "—"} />
                      </div>
                    </div>
                  ); })()}

                  <div className="grid gap-6 p-5 sm:p-6 xl:grid-cols-2">
                    <div>
                      <StepTitle n={1} title="Activities" right={`${done}/${live.length} done`} />
                      <div className="mt-3 space-y-2">
                        {live.map((pb) => {
                          const id = pb.replaced_by_block_id ?? pb.block_id;
                          const result = pb.completion_status as "completed" | "partial" | "not_done" | null;
                          return (
                            <div key={pb.position} className="rounded-2xl border bg-background p-3">
                              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex">
                                <p className="min-w-0 flex-1 text-sm font-semibold">{name(id)} <span className="font-mono text-xs font-normal text-muted-foreground">{id}</span></p>
                                <BlockResult planId={p.plan_id} blockId={id} result={result} planned={pb.units_planned ?? 1} done={pb.units_done} readOnly={ro} pending={ev.isPending} onSave={(v) => ev.mutate(v)} />
                              </div>
                              {id === "RES_03" && <BarrierStep planId={p.plan_id} readOnly={ro} actions={escalations.data?.filter((a) => a.plan_id === p.plan_id) ?? []} />}
                            </div>
                          );
                        })}
                      </div>
                      {role === "Manager" && ["accepted", "in_progress", "completed"].includes(p.status) && <div className="mt-4"><TeamProgress planId={p.plan_id} readOnly={p.status === "completed" || legacy} /></div>}
                    </div>

                    {!live.some((pb) => (pb.replaced_by_block_id ?? pb.block_id).startsWith("FUP")) && (
                      <div>
                        <StepTitle n={2} title="Team pulse and closing" />
                        <div className="mt-3"><FollowUpStep plan={p} role={role} onSend={(planId) => ev.mutate({ planId, blockId: "FOLLOWUP", type: "followup_sent" })} onClose={(v) => close.mutate(v)} closing={close.isPending} /></div>
                      </div>
                    )}

                    {p.outcomes.length > 0 && (
                      <div className="xl:col-span-2">
                        <StepTitle n={3} title="Result" />
                        <div className="mt-3 space-y-2">
                          {[...p.outcomes].sort((a, b) => Number(a.window_days) - Number(b.window_days)).map((o) => (
                            <div key={o.outcome_id} className="grid grid-cols-2 gap-3 rounded-2xl bg-secondary/40 p-4 sm:grid-cols-4">
                              <Stat label="Before" value={fmt(o.baseline, 2)} />
                              <Stat label="After" value={o.comparable_flag ? fmt(o.followup, 2) : "Hidden"} />
                              <Stat label="Change" value={o.comparable_flag ? signed(o.delta) : "—"} tone={Number(o.delta) > 0 ? "up" : Number(o.delta) < 0 ? "down" : "flat"} />
                              <Stat label="Window" value={o.window_label ?? `${o.window_days} d`} help={o.comparable_flag ? `${o.n_baseline} answers before, ${o.n_followup} after.` : "Fewer than 5 answers, so the result is hidden."} />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
          </div>
          )}
        </>
      )}
      <details className="group rounded-3xl border bg-card p-5 shadow-[var(--shadow-card)]">
        <summary className="cursor-pointer list-none font-display text-lg font-bold">What we are learning <span className="text-sm font-normal text-muted-foreground">· costs and which activities go with better results</span></summary>
        <p className="mt-2 text-xs text-muted-foreground">Based on synthetic data. These are associations, not proof that an activity caused a change.</p>
        {role === "Manager" && <div className="mt-4"><FinancialImpactPanel /></div>}
        <BlockAssociations effects={effects.data} name={name} />
      </details>
    </div>
  );
}

type NextPlan = { status: string; follow_up_date: string | null; plan_followups: unknown };
/** Plain-words next action for a plan, from its stage. */
function nextMove(p: NextPlan, total: number, done: number, today: string) {
  if (p.status === "completed") return { short: "Closed", title: "This plan is closed.", why: "Read the result below and take what worked to your next plan." };
  if (!["accepted", "in_progress"].includes(p.status)) return { short: "Read-only", title: "This plan is kept for history.", why: "Nothing to do here." };
  if (done < total) return { short: `Mark ${total - done} activit${total - done === 1 ? "y" : "ies"}`, title: `Finish and mark ${total - done} of ${total} activities.`, why: "Do each activity with your team, then mark how it went so the pulse can measure it." };
  if (!p.plan_followups && p.follow_up_date && p.follow_up_date > today) return { short: `Pulse on ${p.follow_up_date}`, title: "Activities done. Wait for the team pulse.", why: `The one-question pulse opens on ${p.follow_up_date}. You can also send it now.` };
  if (!p.plan_followups) return { short: "Send the pulse", title: "Measure the result: send the team pulse.", why: "Your team answers one question again so you can see if it improved." };
  return { short: "Close the plan", title: "Answer two questions and close the plan.", why: "The pulse is in. Tell us if you did what you said and if it made a difference." };
}

function Ring({ pct, on }: { pct: number; on: boolean }) {
  const r = 18, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 44 44" className="size-11 shrink-0" aria-hidden>
      <circle cx="22" cy="22" r={r} fill="none" strokeWidth="5" className={on ? "stroke-primary-foreground/25" : "stroke-muted"} />
      <circle cx="22" cy="22" r={r} fill="none" strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform="rotate(-90 22 22)" className={on ? "stroke-primary-foreground" : "stroke-primary"} />
      <text x="22" y="26" textAnchor="middle" className={`text-[11px] font-bold ${on ? "fill-primary-foreground" : "fill-foreground"}`}>{Math.round(pct * 100)}%</text>
    </svg>
  );
}

function MiniFig({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-secondary/60 px-3 py-2"><p className="text-[11px] font-semibold text-muted-foreground">{label}</p><p className="font-display text-lg font-bold tabular-nums">{value}</p></div>;
}

function Summary({ label, value, hint, pct }: { label: string; value: string; hint?: string; pct?: number | null }) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold tabular-nums">{value}</p>
      {pct != null && <div className="mt-2 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(pct * 100)}%` }} /></div>}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function StepTitle({ n, title, right }: { n: number; title: string; right?: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{n}</span>
      <h3 className="flex-1 font-display text-base font-bold">{title}</h3>
      {right && <span className="text-sm font-semibold tabular-nums text-muted-foreground">{right}</span>}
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
