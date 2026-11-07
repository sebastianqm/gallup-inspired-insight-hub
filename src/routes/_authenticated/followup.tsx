import { createFileRoute } from "@tanstack/react-router";
import { useCopy } from "@/lib/app-config";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, MinusCircle, Send, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { answerFollowup, getBlockEffects, logEvent } from "@/lib/huddle.functions";
import { FOLLOW_UP_QUESTIONS, isPulseOpen, pulseWindow } from "@/lib/lifecycle.rules";
import { blocksQ, plansQ } from "@/lib/queries";
import { planNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { TeamProgress } from "@/components/hu/TeamProgress";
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
  const plans = useQuery({ ...plansQ(teamId), enabled: role !== "HR" });
  const { data: blocks } = useQuery(blocksQ);
  const effects = useQuery({ queryKey: ["effects"], queryFn: () => getBlockEffects() });
  const ev = useMutation({
    mutationFn: (v: { planId: string; blockId: string; type: "completed" | "followup_sent"; outcome?: "completed" | "partial" | "not_done" }) => logEvent({ data: { ...v, role } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["plans", teamId] });
      qc.invalidateQueries({ queryKey: ["effects"] });
      toast.success("Event recorded.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not record the event."),
  });
  const close = useMutation({
    mutationFn: (v: { planId: string; didWhatWeSaid: "yes" | "partly" | "no"; madeDifference: "yes" | "unsure" | "no" }) => answerFollowup({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["plans", teamId] });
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
        <div className="space-y-5">
          {plans.data?.length === 0 && <Empty>No plans for this team yet.</Empty>}
          {plans.data?.map((p) => {
            const o = p.outcomes[0];
            const live = p.plan_blocks.filter((b) => b.decision !== "removed").sort((a, b) => a.position - b.position);
            return (
              <Panel key={p.plan_id} tint>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-primary">Plan #{planNumber(plans.data, p.plan_id) ?? p.plan_id}</span>
                  <Pill tone="navy">{p.status.replace("_", " ")}</Pill>
                </div>
                {role === "Manager" && ["accepted", "in_progress", "completed"].includes(p.status) && <TeamProgress planId={p.plan_id} />}
                {o ? [...p.outcomes].sort((a, b) => Number(a.window_days) - Number(b.window_days)).map((o) => (
                  <div key={o.outcome_id} className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-5">
                    <Stat label={`Baseline (n=${o.n_baseline})`} value={fmt(o.baseline, 2)} />
                    <Stat label={`Follow-up (n=${o.n_followup})`} value={fmt(o.followup, 2)} />
                    <Stat label="Delta" value={signed(o.delta)} tone={Number(o.delta) > 0 ? "up" : Number(o.delta) < 0 ? "down" : "flat"} />
                    <Stat label="Window" value={o.window_label ?? `${o.window_days} d`} />
                    <div><Label>Comparable</Label><div className="mt-2"><Pill tone={o.comparable_flag ? "ok" : "warn"}>{o.comparable_flag ? "Yes" : "No"}</Pill></div></div>
                  </div>
                )) : (
                  <p className="mt-3 text-sm text-muted-foreground">No follow-up result yet. Metric: {o === undefined ? "pending pulse" : ""}</p>
                )}
                <div className="mt-5 space-y-2">
                  {live.map((pb) => {
                    const id = pb.replaced_by_block_id ?? pb.block_id;
                    const done = p.events.some((e) => e.block_id === id && e.event_type === "completed");
                    const notDone = p.events.some((e) => e.block_id === id && e.event_type === "not_completed");
                    const sent = p.events.some((e) => e.block_id === id && e.event_type === "followup_sent");
                    return (
                      <div key={pb.position} className="flex flex-wrap items-center gap-2 rounded-lg border bg-background px-3 py-2">
                        <span className="font-mono text-xs font-semibold text-primary">{id}</span>
                        <span className="flex-1 text-sm">{name(id)}</span>
                        {done ? <Pill tone="ok">completed</Pill> : notDone ? <Pill tone="bad">not completed</Pill> : p.status === "removed" ? <Pill tone="bad">plan removed</Pill> : (
                          role === "Manager" && ["accepted", "in_progress"].includes(p.status) && <Button size="sm" variant="outline" onClick={() => ev.mutate({ planId: p.plan_id, blockId: id, type: "completed" })}><CheckCircle2 /> Mark block completed</Button>
                        )}
                        {id.startsWith("FUP") && (sent ? <Pill>pulse sent</Pill> : role === "Manager" && ["accepted", "in_progress"].includes(p.status) && (
                          <Button size="sm" onClick={() => ev.mutate({ planId: p.plan_id, blockId: id, type: "followup_sent" })}><Send /> Send follow-up pulse</Button>
                        ))}
                      </div>
                    );
                  })}
                  {!live.some((pb) => (pb.replaced_by_block_id ?? pb.block_id).startsWith("FUP")) && (
                    <div className="rounded-lg border border-dashed bg-background px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">FOLLOW-UP</span>
                        <span className="flex-1 text-sm">Follow-up pulse · {p.focus_item} is re-asked{p.follow_up_date ? ` · due ${p.follow_up_date}` : ""}</span>
                        <Pill tone="navy" help="Follow-up is a fixed system step, not a block. It is never ranked, replaced or costed, and it produces the plan's outcome.">System step</Pill>
                        {p.events.some((e) => e.block_id === "FOLLOWUP" && e.event_type === "followup_sent") ? <Pill>pulse sent</Pill> : role === "Manager" && ["accepted", "in_progress"].includes(p.status) && (
                          <Button size="sm" onClick={() => ev.mutate({ planId: p.plan_id, blockId: "FOLLOWUP", type: "followup_sent" })}><Send /> Send follow-up pulse</Button>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-muted-foreground">Then answer two questions: “{FOLLOW_UP_QUESTIONS[0]}” and “{FOLLOW_UP_QUESTIONS[1]}”.</p>
                    </div>
                  )}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
      {role === "Manager" && <FinancialImpactPanel />}
      <Panel className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>Block associations</Label>
          <Pill tone="warn">Illustrative only. Not enough cycles for a reliable estimate.</Pill>
        </div>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="py-2">Block</th><th className="text-right">Cycles</th><th className="text-right">Mean 12-week Q04 change (mean score) associated with completion</th><th className="text-right">Reportable</th>
            </tr>
          </thead>
          <tbody>
            {effects.data?.map((e) => (
              <tr key={e.block_id} className="border-b last:border-0">
                <td className="py-2"><span className="font-mono font-semibold">{e.block_id}</span> {name(e.block_id)}</td>
                <td className="text-right tabular-nums">{e.cycles}</td>
                <td className="text-right tabular-nums">{signed(e.mean_delta)}</td>
                <td className="text-right">{e.reportable ? <Pill tone="ok">yes</Pill> : <Pill>no (&lt;10 cycles)</Pill>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
