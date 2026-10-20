import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { ArrowDown, Check, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { decideBlock, getReplaceOptions } from "@/lib/huddle.functions";
import { blocksQ, edgesQ, plansQ } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, PageTitle, Panel, Pill, fmt } from "@/components/hu/kit";

export const Route = createFileRoute("/_authenticated/_authenticated/builder")({
  head: () => ({
    meta: [
      { title: "Block Sequence Builder — HuddleUp" },
      { name: "description", content: "Review, accept, replace or remove each recommended action block." },
      { property: "og:title", content: "Block Sequence Builder — HuddleUp" },
      { property: "og:description", content: "Accept, replace or remove approved action blocks in your plan." },
    ],
  }),
  component: Builder,
});

function Builder() {
  const { teamId, role } = useApp();
  const qc = useQueryClient();
  const plans = useQuery(plansQ(teamId));
  const { data: blocks } = useQuery(blocksQ);
  const { data: edges } = useQuery(edgesQ);
  const [replacing, setReplacing] = useState<number | null>(null);
  const plan = plans.data?.[0];

  const decide = useMutation({
    mutationFn: (v: { position: number; decision: "accepted" | "replaced" | "removed"; replacementId?: string }) =>
      decideBlock({ data: { planId: plan!.plan_id, role, ...v } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["plans", teamId] });
      setReplacing(null);
      toast.success("Decision recorded.");
    },
    onError: (e) => toast.error(e.message),
  });
  const options = useQuery({
    queryKey: ["replace", plan?.plan_id, replacing],
    queryFn: () => getReplaceOptions({ data: { planId: plan!.plan_id, position: replacing! } }),
    enabled: replacing !== null && !!plan,
  });

  const seq = plan ? [...plan.plan_blocks].sort((a, b) => a.position - b.position) : [];
  const live = seq.filter((p) => p.decision !== "removed");

  return (
    <div>
      <PageTitle title="Block Sequence Builder" sub="Blocks come only from the approved library and follow the Action Graph. Every decision is logged." />
      {!plan && <Empty>No plan for this team yet. Go to Manager Home and choose “Get recommended plan”.</Empty>}
      {plan && (
        <div className="mx-auto max-w-2xl">
          <div className="mb-4 flex items-center justify-between text-sm">
            <span className="font-mono text-muted-foreground">Plan {plan.plan_id} · {plan.recommender_version}</span>
            <Pill tone="navy">{plan.status.replace("_", " ")}</Pill>
          </div>
          {seq.map((pb, i) => {
            const id = pb.replaced_by_block_id ?? pb.block_id;
            const b = blocks?.find((x) => x.block_id === id);
            const nextLive = live[live.indexOf(pb) + 1];
            const nextId = nextLive ? nextLive.replaced_by_block_id ?? nextLive.block_id : null;
            const linked = nextId && edges?.some((e) => e.from_block_id === id && e.to_block_id === nextId);
            const removed = pb.decision === "removed";
            return (
              <Fragment key={pb.position}>
                <Panel tint className={removed ? "opacity-50" : ""}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{pb.position}</span>
                        <span className="font-mono text-sm font-semibold text-primary">{id}</span>
                        <Pill tone={removed ? "bad" : pb.decision === "pending" ? "soft" : "navy"}>{pb.decision}</Pill>
                      </div>
                      <Link to="/blocks/$blockId" params={{ blockId: id }} className="mt-2 block text-lg font-bold hover:underline">{b?.name}</Link>
                      {pb.replaced_by_block_id && <div className="text-xs text-muted-foreground">Replaced {pb.block_id}</div>}
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-muted-foreground">score_final</div>
                      <div className="text-2xl font-extrabold tabular-nums text-primary">{fmt(pb.score_final, 3)}</div>
                    </div>
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
                    <div><dt className="text-xs text-muted-foreground">Actor</dt><dd className="font-medium">{b?.actor}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Duration</dt><dd className="font-medium">{b?.duration_minutes} min</dd></div>
                    <div className="col-span-2"><dt className="text-xs text-muted-foreground">Measurement</dt><dd className="font-medium">{b?.measurement}</dd></div>
                    <div className="col-span-2 sm:col-span-4"><dt className="text-xs text-muted-foreground">Sources</dt><dd className="font-mono text-xs">{b?.evidence_source_ids.length ? b.evidence_source_ids.join(", ") : "None cited"}</dd></div>
                  </dl>
                  {role === "Manager" && !removed && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => decide.mutate({ position: pb.position, decision: "accepted" })} disabled={decide.isPending || pb.decision === "accepted"}><Check /> Accept</Button>
                      <Button size="sm" variant="outline" onClick={() => setReplacing(pb.position)} disabled={decide.isPending}><RefreshCw /> Replace</Button>
                      <Button size="sm" variant="ghost" onClick={() => decide.mutate({ position: pb.position, decision: "removed" })} disabled={decide.isPending}><Trash2 /> Remove</Button>
                    </div>
                  )}
                </Panel>
                {i < seq.length - 1 && (
                  <div className="flex flex-col items-center py-2 text-xs text-muted-foreground">
                    <ArrowDown className={linked ? "text-primary" : "text-muted-foreground"} />
                    {!removed && nextId && !linked && <span>Not linked on the Action Graph</span>}
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      )}
      <Dialog open={replacing !== null} onOpenChange={(o) => !o && setReplacing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replace block</DialogTitle>
            <DialogDescription>Only active, eligible blocks that stay valid on the Action Graph are listed.</DialogDescription>
          </DialogHeader>
          {options.isLoading && <div className="h-16 animate-pulse rounded bg-muted" />}
          {options.data?.length === 0 && <Empty>No eligible replacement for this position.</Empty>}
          <div className="space-y-2">
            {options.data?.map((o) => (
              <button key={o.block_id} onClick={() => decide.mutate({ position: replacing!, decision: "replaced", replacementId: o.block_id })} className="flex w-full items-center justify-between rounded-lg border bg-card px-3 py-2 text-left hover:bg-secondary">
                <span><span className="font-mono text-sm font-semibold text-primary">{o.block_id}</span> {o.name}</span>
                <RefreshCw className="size-4 text-muted-foreground" />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
