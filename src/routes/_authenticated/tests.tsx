import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Play, XCircle } from "lucide-react";
import { runAgentChecks, runChecks } from "@/lib/huddle.functions";
import { Button } from "@/components/ui/button";
import { Empty, PageTitle, Panel, Pill } from "@/components/hu/kit";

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
  const run = useMutation<Check[]>({ mutationFn: () => (id === "engine" ? runChecks() : runAgentChecks({ data: { suite: id } })) });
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
          <Button help={id === "engine" ? "Run deterministic engine and privacy checks without AI calls." : "Run live checks for this agent. AI calls consume credits and may take about a minute."} size="sm" onClick={() => run.mutate()} disabled={run.isPending}><Play /> {run.isPending ? "Running…" : "Run"}</Button>
        </div>
      </div>
      {run.error && <div className="mt-3"><Empty>{run.error.message}</Empty></div>}
      <div className="mt-3 space-y-1.5">
        {(run.data ?? []).map((c) => (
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
  return (
    <div>
      <PageTitle title="System Checks" sub="Runs live checks against the database and the four agents. Each agent suite takes about a minute." />
      <div className="space-y-4">{SUITES.map((s) => <Suite key={s.id} {...s} />)}</div>
    </div>
  );
}
