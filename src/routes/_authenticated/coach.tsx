import { createFileRoute, Link } from "@tanstack/react-router";
import { useCopy } from "@/lib/app-config";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { CoachPortrait } from "@/components/hu/CoachPortrait";
import { useApp } from "@/lib/app-state";
import { blocksQ, plansQ, itemsQ } from "@/lib/queries";
import { planStage } from "@/lib/lifecycle.rules";
import { cn } from "@/lib/utils";
import { ChatPanel } from "@/components/hu/ChatPanel";
import { PageTitle, Empty } from "@/components/hu/kit";

export const Route = createFileRoute("/_authenticated/coach")({
  validateSearch: (s: Record<string, unknown>): { plan?: string } => (typeof s["plan"] === "string" ? { plan: s["plan"] } : {}),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Conversation Coach — HuddleUp" },
      { name: "description", content: "Pick an active plan and one of its blocks, then chat with an AI coach to prepare and run it." },
      { property: "og:title", content: "Conversation Coach — HuddleUp" },
      { property: "og:description", content: "Friendly AI coaching for the blocks in your active plans." },
    ],
  }),
  component: Coach,
});

function Coach() {
  const copy = useCopy();
  const { teamId, blockId, setBlockId } = useApp();
  const { data: blocks } = useQuery(blocksQ);
  const { data: items } = useQuery(itemsQ);
  const plans = useQuery(plansQ(teamId));
  const active = (plans.data ?? []).filter((p) => ["accepted", "in_progress"].includes(planStage(p)));
  const { plan: planParam } = Route.useSearch();
  const [planId, setPlanId] = useState<string | null>(planParam ?? null);
  // The coach starts as an open conversation: nothing is preselected.
  useEffect(() => { if (!planParam) setBlockId(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = active.find((p) => p.plan_id === planId);
  const steps = (plan?.plan_blocks ?? []).filter((x) => x.decision !== "removed").sort((a, b) => a.position - b.position);
  const done = new Set((plan?.events ?? []).filter((e) => e.event_type === "completed").map((e) => e.block_id));
  const b = blockId && steps.some((s) => s.block_id === blockId) ? blocks?.find((x) => x.block_id === blockId) : undefined;
  const label = (id: string | null) => items?.find((i) => i.item_id === id)?.short_label ?? id ?? "Plan";
  const chip = (on: boolean) => cn("rounded-full border px-3 py-1 text-xs font-semibold transition", on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted");

  return (
    <div>
      <PageTitle title={copy("coach.title")} sub={copy("coach.sub")} />
      {plans.isLoading ? <div className="h-64 animate-pulse rounded-3xl bg-muted" /> : !active.length ? (
        <Empty>No accepted or in-progress plans yet. <Link to="/builder" className="font-semibold text-primary hover:underline">Accept a plan</Link> to start coaching.</Empty>
      ) : (
        <section className="flex h-[720px] flex-col overflow-hidden rounded-3xl border bg-card shadow-[var(--shadow-card)]">
          <header className="space-y-3 border-b bg-mint/40 p-5">
            <div className="flex items-center gap-3">
              <CoachPortrait className="size-11" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-muted-foreground">Talking about</div>
                <div className="font-display text-lg font-bold leading-tight">{b ? b.name : plan ? label(plan.focus_item) : "Your team and plans"}</div>
              </div>
              {b && <Link to="/blocks/$blockId" params={{ blockId: b.block_id }} className="shrink-0 rounded-full border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted">Details</Link>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Focus (optional):</span>
              <button className={chip(!plan)} onClick={() => { setPlanId(null); setBlockId(null); }}>Open conversation</button>
              {active.map((p) => (
                <button key={p.plan_id} className={chip(p.plan_id === plan?.plan_id)} onClick={() => { setPlanId(p.plan_id); setBlockId(null); }}>{label(p.focus_item)}</button>
              ))}
            </div>
            {plan && steps.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">Step:</span>
                {steps.map((s) => {
                  const blk = blocks?.find((x) => x.block_id === s.block_id);
                  return (
                    <button key={s.block_id} className={chip(s.block_id === blockId)} onClick={() => setBlockId(s.block_id === blockId ? null : s.block_id)}>
                      {done.has(s.block_id) && <Check className="mr-1 inline size-3" />}{blk?.name ?? "Step"}
                    </button>
                  );
                })}
              </div>
            )}
          </header>
          <ChatPanel coachMode className="min-h-0 flex-1 p-4" />
        </section>
      )}
    </div>
  );
}
