import { createFileRoute } from "@tanstack/react-router";
import { useCopy } from "@/lib/app-config";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Clock } from "lucide-react";
import { toast } from "sonner";
import { getMyTeamPlan, markMyActivity } from "@/lib/team.functions";
import { Empty, Meter, PageTitle, Panel, Pill } from "@/components/hu/kit";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/my-plan")({
  head: () => ({
    meta: [
      { title: "My team plan — HuddleUp" },
      { name: "description", content: "See your team's action plan and mark the activities you have done." },
      { property: "og:title", content: "My team plan — HuddleUp" },
      { property: "og:description", content: "Your team's action plan activities in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MyPlan,
});

function MyPlan() {
  const copy = useCopy();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["my-plan"], queryFn: () => getMyTeamPlan() });
  const mark = useMutation({
    mutationFn: (v: { planId: string; blockId: string; done: boolean }) => markMyActivity({ data: v }),
    onSuccess: (_r, v) => { void qc.invalidateQueries({ queryKey: ["my-plan"] }); toast.success(v.done ? "Nice work — activity marked as done." : "Activity reopened."); },
    onError: e => toast.error(e instanceof Error ? e.message : "Could not save."),
  });
  return (
    <div>
      <PageTitle title={copy("myplan.title")} sub="Your team works on these together. Mark each activity when you have done your part." />
      {q.isLoading && <p className="text-sm text-muted-foreground">Loading your plan…</p>}
      {q.error && <Empty>{q.error.message}</Empty>}
      {q.data?.length === 0 && <Empty>Your manager hasn't shared a plan yet.</Empty>}
      <div className="space-y-5">
        {q.data?.map(p => (
          <Panel key={p.planId} tint>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-primary">Plan #{p.number}{p.focus ? ` · ${p.focus}` : ""}</span>
              <Pill tone={p.status === "completed" ? "ok" : "navy"}>{p.status.replace("_", " ")}</Pill>
            </div>
            <div className="mt-3 flex items-center gap-3"><div className="flex-1"><Meter value={Math.round(p.progress * 100)} /></div><span className="text-sm font-bold tabular-nums">{Math.round(p.progress * 100)}%</span></div>
            <ol className="mt-4 space-y-3">
              {p.steps.map((s, i) => (
                <li key={s.blockId} className={cn("rounded-2xl border bg-background p-4", s.done && "bg-mint/40")}>
                  <div className="flex items-start gap-3">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold">{s.name}</div>
                      {s.objective && <p className="mt-1 text-sm text-muted-foreground">{s.objective}</p>}
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                        {s.minutes && <span className="inline-flex items-center gap-1"><Clock className="size-3" />{s.minutes} min</span>}
                        {s.due && <span>Due {s.due}</span>}
                      </div>
                    </div>
                    {p.status !== "completed" && (
                      <button
                        aria-label={s.done ? `Reopen ${s.name}` : `Mark ${s.name} done`}
                        disabled={mark.isPending}
                        onClick={() => mark.mutate({ planId: p.planId, blockId: s.blockId, done: !s.done })}
                        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition hover:bg-muted"
                      >
                        {s.done ? <CheckCircle2 className="size-4 text-primary" /> : <Circle className="size-4" />}{s.done ? "Done" : "Mark done"}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </Panel>
        ))}
      </div>
    </div>
  );
}
