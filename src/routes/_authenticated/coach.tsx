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
import { CoachMemory } from "@/components/hu/CoachMemory";
import { PageTitle } from "@/components/hu/kit";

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
  const [ready, setReady] = useState(false);
  useEffect(() => { if (!planParam) setBlockId(null); setReady(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = active.find((p) => p.plan_id === planId);
  const steps = (plan?.plan_blocks ?? []).filter((x) => x.decision !== "removed").sort((a, b) => a.position - b.position);
  const done = new Set((plan?.events ?? []).filter((e) => e.event_type === "completed").map((e) => e.block_id));
  const b = blockId && steps.some((s) => s.block_id === blockId) ? blocks?.find((x) => x.block_id === blockId) : undefined;
  const label = (id: string | null) => items?.find((i) => i.item_id === id)?.short_label ?? id ?? "Plan";
  // Follow the conversation: when the talk turns to one plan (or one of its steps), show that plan's steps.
  const followTalk = (question: string, answer: string) => {
    const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const q = norm(question), all = norm(`${question} ${answer}`);
    const stepsOf = (p: (typeof active)[number]) => (p.plan_blocks ?? []).filter((x) => x.decision !== "removed");
    const nameOf = (id: string) => norm(blocks?.find((x) => x.block_id === id)?.name ?? "\u0000");
    // Only the manager's own words pick a plan or step; the coach's reply never selects one.
    void all;
    for (const text of [q]) {
      const byStep = active.flatMap((p) => stepsOf(p).filter((s) => text.includes(nameOf(s.block_id))).map((s) => ({ p, s })));
      if (byStep.length === 1) { setPlanId(byStep[0]!.p.plan_id); setBlockId(byStep[0]!.s.block_id); return; }
      const byPlan = active.filter((p) => text.includes(norm(label(p.focus_item))) || (p.focus_item && new RegExp(`\\b${p.focus_item.toLowerCase()}\\b`).test(text)));
      if (byPlan.length === 1) { if (byPlan[0]!.plan_id !== planId) { setPlanId(byPlan[0]!.plan_id); setBlockId(null); } return; }
    }
  };
  const chip = (on: boolean) => cn("rounded-full border px-3 py-1 text-xs font-semibold transition", on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted");

  return (
    <div>
      <PageTitle title={copy("coach.title")} sub={copy("coach.sub")} />
      {plans.isLoading ? <div className="h-64 animate-pulse rounded-3xl bg-muted" /> : (
        <section className="flex h-[720px] flex-col overflow-hidden rounded-3xl border bg-card shadow-[var(--shadow-card)]">
          <header className="space-y-3 border-b bg-mint/40 p-5">
            <div className="flex items-center gap-3">
              <CoachPortrait className="size-11" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-muted-foreground">Talking about</div>
                <div className="font-display text-lg font-bold leading-tight">{b ? b.name : plan ? label(plan.focus_item) : "Your team and plans"}</div>
              </div>
              <CoachMemory />
              {b && <Link to="/blocks/$blockId" params={{ blockId: b.block_id }} className="shrink-0 rounded-full border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted">Details</Link>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!plan ? !active.length ? (
                <span className="text-xs text-muted-foreground">No plan running. Talk about your team in general, or share notes and transcripts. <Link to="/builder" className="font-semibold text-primary hover:underline">Start a plan</Link></span>
              ) : (
                <>
                  <span className="text-xs text-muted-foreground">Optional — your plans in progress:</span>
                  {active.map((p) => (
                    <button key={p.plan_id} className={chip(false)} onClick={() => { setPlanId(p.plan_id); setBlockId(null); }}>{label(p.focus_item)}</button>
                  ))}
                </>
              ) : (
                <>
                  <button className={chip(false)} onClick={() => { setPlanId(null); setBlockId(null); }}>← All plans</button>
                  <span className="text-xs text-muted-foreground">Steps (optional):</span>
                  {steps.map((s) => {
                    const blk = blocks?.find((x) => x.block_id === s.block_id);
                    return (
                      <button key={s.block_id} className={chip(s.block_id === blockId)} onClick={() => setBlockId(s.block_id === blockId ? null : s.block_id)}>
                        {done.has(s.block_id) && <Check className="mr-1 inline size-3" />}{blk?.name ?? "Step"}
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          </header>
          {ready && <ChatPanel coachMode onReply={followTalk} className="min-h-0 flex-1 p-4" />}
        </section>
      )}
    </div>
  );
}
