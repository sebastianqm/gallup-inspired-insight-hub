import { createFileRoute, Link } from "@tanstack/react-router";
import { useCopy } from "@/lib/app-config";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Check, Clock, MessageCircleHeart, User } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { blocksQ, plansQ, itemsQ } from "@/lib/queries";
import { planStage } from "@/lib/lifecycle.rules";
import { cn, planNumber } from "@/lib/utils";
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
  const [planId, setPlanId] = useState<string | null>(null);
  const plan = active.find((p) => p.plan_id === (planParam ?? planId)) ?? active[0];
  const steps = (plan?.plan_blocks ?? []).filter((x) => x.decision !== "removed").sort((a, b) => a.position - b.position);
  const done = new Set((plan?.events ?? []).filter((e) => e.event_type === "completed").map((e) => e.block_id));
  const inPlan = steps.some((s) => s.block_id === blockId);

  useEffect(() => {
    if (plan && !inPlan && steps[0]) setBlockId(steps.find((s) => !done.has(s.block_id))?.block_id ?? steps[0].block_id);
  }, [plan?.plan_id, inPlan]); // eslint-disable-line react-hooks/exhaustive-deps

  const b = inPlan ? blocks?.find((x) => x.block_id === blockId) : undefined;

  return (
    <div>
      <PageTitle title={copy("coach.title")} sub={copy("coach.sub")} />
      {plans.isLoading ? <div className="h-64 animate-pulse rounded-3xl bg-muted" /> : !active.length ? (
        <Empty>No accepted or in-progress plans yet. <Link to="/builder" className="font-semibold text-primary hover:underline">Accept a plan</Link> to start coaching.</Empty>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <aside className="space-y-5">
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">1 · Plan</div>
              <div className="space-y-2">
                {active.map((p) => {
                  const on = p.plan_id === plan?.plan_id;
                  return (
                    <button key={p.plan_id} onClick={() => setPlanId(p.plan_id)} className={cn("w-full rounded-2xl border p-3 text-left transition", on ? "border-primary bg-mint/50 ring-2 ring-primary/20" : "bg-card hover:bg-muted/60")}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-muted-foreground">Plan #{planNumber(plans.data, p.plan_id) ?? p.plan_id}</span>
                        <span className={cn("rounded-full px-2 py-0.5 font-semibold capitalize", planStage(p) === "in_progress" ? "bg-mint text-mint-foreground" : "bg-lavender text-lavender-foreground")}>{planStage(p).replace("_", " ")}</span>
                      </div>
                      <div className="mt-1 font-semibold">{p.focus_item} · {items?.find((i) => i.item_id === p.focus_item)?.short_label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">2 · Step</div>
              <ol className="relative space-y-2 before:absolute before:bottom-4 before:left-[19px] before:top-4 before:w-px before:bg-border">
                {steps.map((s, i) => {
                  const blk = blocks?.find((x) => x.block_id === s.block_id);
                  const on = s.block_id === blockId;
                  const isDone = done.has(s.block_id);
                  return (
                    <li key={s.block_id} className="relative">
                      <button onClick={() => setBlockId(s.block_id)} className={cn("flex w-full items-start gap-3 rounded-2xl p-2 text-left transition", on ? "bg-card shadow-[var(--shadow-card)] ring-1 ring-primary/30" : "hover:bg-muted/60")}>
                        <span className={cn("relative z-10 grid size-6 shrink-0 place-items-center rounded-full border-2 bg-background text-[11px] font-bold", isDone ? "border-primary bg-primary text-primary-foreground" : on ? "border-primary text-primary" : "text-muted-foreground")}>{isDone ? <Check className="size-3" /> : i + 1}</span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold leading-tight">{blk?.name ?? s.block_id}</span>
                          <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground"><User className="size-3" />{blk?.actor}<Clock className="size-3" />{blk?.duration_minutes} min</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </aside>

          <section className="flex h-[680px] flex-col overflow-hidden rounded-3xl border bg-card shadow-[var(--shadow-card)]">
            {b ? (
              <>
                <header className="flex items-start gap-3 border-b bg-mint/40 p-5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground"><MessageCircleHeart className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-muted-foreground">Coaching you on</div>
                    <div className="font-display text-lg font-bold leading-tight">{b.name}</div>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{b.objective}</p>
                  </div>
                  <Link to="/blocks/$blockId" params={{ blockId: b.block_id }} className="shrink-0 rounded-full border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted">Details</Link>
                </header>
                <ChatPanel key={b.block_id} coachMode className="min-h-0 flex-1 p-4" />
              </>
            ) : <div className="grid flex-1 place-items-center text-sm text-muted-foreground">Choose a step to start.</div>}
          </section>
        </div>
      )}
    </div>
  );
}
