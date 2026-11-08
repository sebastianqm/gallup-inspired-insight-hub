import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CheckCircle2, RotateCcw, Search, XCircle } from "lucide-react";
import { rebuildFromTrace } from "@/lib/huddle.functions";
import { tracesQ } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty, Label, PageTitle, Panel, Pill } from "@/components/hu/kit";

export const Route = createFileRoute("/_authenticated/audit")({
  validateSearch: (s: Record<string, unknown>) => ({ q: typeof s["q"] === "string" ? s["q"] : "" }),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Audit Trace — HuddleUp" },
      { name: "description", content: "Inspect every recommendation: inputs, module calls, validators and model version." },
      { property: "og:title", content: "Audit Trace — HuddleUp" },
      { property: "og:description", content: "Full traceability for every recommendation." },
    ],
  }),
  component: Audit,
});

type Validator = { name: string; pass: boolean; detail?: string };
type Call = { module: string; output?: unknown };

function Audit() {
  const { q: initial } = Route.useSearch();
  const [term, setTerm] = useState(initial);
  const [q, setQ] = useState(initial);
  const traces = useQuery(tracesQ(q));
  const rebuild = useMutation({ mutationFn: (traceId: string) => rebuildFromTrace({ data: { traceId } }) });

  return (
    <div>
      <PageTitle title="Audit Trace" sub="Search by trace_id or plan_id. Try P01 or TRC_P01." />
      <form className="mb-5 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); setQ(term.trim()); }}>
        <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="trace_id or plan_id" />
        <Button type="submit"><Search /> Search</Button>
      </form>
      {traces.data?.length === 0 && <Empty>No trace matches.</Empty>}
      <div className="space-y-4">
        {traces.data?.map((t) => {
          const validators = (t.validator_results as Validator[]) ?? [];
          const calls = (t.module_calls as Call[]) ?? [];
          const r = rebuild.variables === t.trace_id ? rebuild.data : undefined;
          return (
            <Panel key={t.trace_id} tint>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono text-sm"><span className="font-semibold text-primary">{t.trace_id}</span> · {t.request_type} {t.plan_id && `· plan ${t.plan_id}`}</div>
                <div className="text-xs text-muted-foreground">{t.model_version} · {new Date(t.created_at).toLocaleString()}</div>
              </div>
              <div className="mt-3 grid gap-4 lg:grid-cols-3">
                <div><Label>Inputs</Label><pre className="mt-1 overflow-x-auto rounded-md bg-background p-2 font-mono text-xs">{JSON.stringify(t.inputs, null, 2)}</pre></div>
                <div>
                  <Label>Module calls</Label>
                  <ol className="mt-1 space-y-1 text-xs">
                    {calls.map((c, i) => (
                      <li key={i} className="rounded-md bg-background p-2"><span className="font-semibold">{i + 1}. {c.module}</span><div className="mt-0.5 truncate font-mono text-muted-foreground">{JSON.stringify(c.output ?? Object.fromEntries(Object.entries(c).filter(([k]) => k !== "module")))}</div></li>
                    ))}
                  </ol>
                </div>
                <div>
                  <Label>Validators</Label>
                  {!validators.length && <p className="mt-1 text-xs text-muted-foreground">None for this request type.</p>}
                  <ul className="mt-1 space-y-1">
                    {validators.map((v) => (
                      <li key={v.name} className="flex items-center gap-2 text-sm">
                        {v.pass ? <CheckCircle2 className="size-4 text-success" /> : <XCircle className="size-4 text-destructive" />}
                        <span className="font-medium">{v.name}</span>
                        <span className="text-xs text-muted-foreground">{v.pass ? "pass" : "fail"}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              {t.request_type.startsWith("recommend") && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Button size="sm" variant="outline" onClick={() => rebuild.mutate(t.trace_id)} disabled={rebuild.isPending}><RotateCcw /> Rebuild recommendation</Button>
                  {r && r.skipped ? <span className="text-sm text-muted-foreground">{r.skipped}</span> : r && (
                    <span className="text-sm">
                      Original <span className="font-mono">{r.original.join(" → ")}</span> · Rebuilt <span className="font-mono">{r.rebuilt.join(" → ")}</span>{" "}
                      <Pill tone={r.match ? "ok" : "bad"}>{r.match ? "match" : "differs"}</Pill>
                    </span>
                  )}
                </div>
              )}
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
