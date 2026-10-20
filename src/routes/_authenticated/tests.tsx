import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Play, XCircle } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { importDemoData, runChecks } from "@/lib/huddle.functions";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Empty, PageTitle, Panel, Pill } from "@/components/hu/kit";

export const Route = createFileRoute("/_authenticated/_authenticated/tests")({
  head: () => ({
    meta: [
      { title: "System Checks — HuddleUp" },
      { name: "description", content: "Nine end-to-end checks for privacy, validators, agents and traceability." },
      { property: "og:title", content: "System Checks — HuddleUp" },
      { property: "og:description", content: "Auditor checks for the HuddleUp engine." },
    ],
  }),
  component: Tests,
});

function Tests() {
  const { role } = useApp();
  const run = useMutation({ mutationFn: () => runChecks() });
  const qc = useQueryClient();
  const reload = useMutation({
    mutationFn: () => importDemoData({ data: { role: "Auditor" } }),
    onSuccess: (r) => { qc.invalidateQueries(); toast.success(`Demo data reloaded: ${r.teams} teams, ${r.employees} employees, ${r.answers} answers.`); },
    onError: (e) => toast.error(e.message),
  });
  if (role !== "Auditor") return <Empty>System checks are available to the Auditor role.</Empty>;
  const passed = run.data?.filter((c) => c.pass).length ?? 0;
  return (
    <div>
      <PageTitle
        title="System Checks"
        sub="Runs nine checks against the live database and agents. Takes about a minute."
        right={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => reload.mutate()} disabled={reload.isPending}>{reload.isPending ? "Reloading…" : "Reload demo data"}</Button>
            <Button onClick={() => run.mutate()} disabled={run.isPending}><Play /> {run.isPending ? "Running…" : "Run all checks"}</Button>
          </div>
        }
      />
      {run.error && <Empty>{run.error.message}</Empty>}
      {run.data && <div className="mb-4"><Pill tone={passed === run.data.length ? "ok" : "bad"}>{passed} of {run.data.length} passed</Pill></div>}
      <div className="space-y-2">
        {(run.data ?? []).map((c) => (
          <Panel key={c.name} tint className="flex items-start gap-3 py-3">
            {c.pass ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-5 shrink-0 text-destructive" />}
            <div className="min-w-0">
              <div className="font-semibold">{c.name} <span className="text-xs font-normal text-muted-foreground">{c.pass ? "pass" : "fail"}</span></div>
              <div className="break-words font-mono text-xs text-muted-foreground">{c.detail}</div>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
