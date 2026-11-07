import { createFileRoute } from "@tanstack/react-router";
import { useCopy } from "@/lib/app-config";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Clock, MessageCircle, Send } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { getMyThread, postMyMessage } from "@/lib/followup-actions.functions";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { answerPulse, getMyTeamPlan, markMyActivity } from "@/lib/team.functions";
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
  const [past,setPast] = useState(false);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["my-plan"], queryFn: () => getMyTeamPlan() });
  const mark = useMutation({
    mutationFn: (v: { planId: string; blockId: string; done: boolean }) => markMyActivity({ data: v }),
    onSuccess: (_r, v) => { void qc.invalidateQueries({ queryKey: ["my-plan"] }); toast.success(v.done ? "Nice work — activity marked as done." : "Activity reopened."); },
    onError: e => toast.error(e instanceof Error ? e.message : "Could not save."),
  });
  const pulse = useMutation({
    mutationFn: (v: { planId: string; score: number }) => answerPulse({ data: v }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["my-plan"] }); toast.success("Thanks — your pulse answer is in."); },
    onError: e => toast.error(e instanceof Error ? e.message : "Could not save your answer."),
  });
  return (
    <div>
      <PageTitle title={copy("myplan.title")} sub="Your team works on these together. Mark each activity when you have done your part." />
      {q.isLoading && <p className="text-sm text-muted-foreground">Loading your plan…</p>}
      {q.error && <Empty>{q.error.message}</Empty>}
      {q.data?.length === 0 && <Empty>Your manager hasn't shared a plan yet.</Empty>}
      <div className="mb-4 flex gap-2"><Button variant={!past ? "default" : "outline"} onClick={()=>setPast(false)}>Current plans</Button><Button variant={past ? "default" : "outline"} onClick={()=>setPast(true)}>Past plans</Button></div>
      <div className="space-y-5">
        {q.data?.filter(p=>past ? ["completed","removed"].includes(p.status) : !["completed","removed"].includes(p.status)).map(p => (
          <Panel key={p.planId} tint>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-primary">Plan #{p.number}{p.focus ? ` · ${p.focus}` : ""}</span>
              {p.isSimulated && <Pill>Simulated history</Pill>}
              <span className="text-xs text-muted-foreground">{new Date(p.createdAt).toLocaleDateString()}</span>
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
                    {!p.readOnly && ["accepted","in_progress"].includes(p.status) && (
                      <Button variant="outline" size="sm"
                        aria-label={s.done ? `Reopen ${s.name}` : `Mark ${s.name} done`}
                        disabled={mark.isPending}
                        onClick={() => mark.mutate({ planId: p.planId, blockId: s.blockId, done: !s.done })}
                        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition hover:bg-muted"
                      >
                        {s.done ? <CheckCircle2 className="size-4 text-primary" /> : <Circle className="size-4" />}{s.done ? "Done" : "Mark done"}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            {!p.isSimulated && p.pulse?.open && (
              <div className="mt-4 rounded-2xl border border-primary/30 bg-mint/30 p-4">
                <div className="text-sm font-bold">{p.pulseQuestion}</div>
                <p className="mt-1 text-xs text-muted-foreground">One question, 1 (not at all) to 5 (completely). Your answer is anonymous — your manager only sees the team average. Open until {p.pulse.closes}.</p>
                {p.pulse.answered ? (
                  <Pill tone="ok" className="mt-2">Answered — thank you</Pill>
                ) : (
                  <div className="mt-2 flex gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Button variant="outline" size="icon" key={n} aria-label={`Pulse score ${n}`} disabled={pulse.isPending} onClick={() => pulse.mutate({ planId: p.planId, score: n })} className="grid size-10 place-items-center rounded-full border bg-background text-sm font-bold transition hover:bg-primary hover:text-primary-foreground">{n}</Button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {!p.isSimulated && <MyThread planId={p.planId} locked={p.readOnly || !["accepted","in_progress"].includes(p.status)} />}
          </Panel>
        ))}
      </div>
    </div>
  );
}

/** Permanent conversation with the manager for this plan; read-only once the plan closes. */
function MyThread({ planId, locked }: { planId: string; locked: boolean }) {
  const qc = useQueryClient();
  const key = ["my-thread", planId];
  const { data } = useQuery({ queryKey: key, queryFn: () => getMyThread({ data: { planId } }), refetchInterval: 15000 });
  const [text, setText] = useState("");
  const post = useMutation({
    mutationFn: () => postMyMessage({ data: { planId, body: text } }),
    onSuccess: () => { setText(""); void qc.invalidateQueries({ queryKey: key }); },
    onError: e => toast.error(e instanceof Error ? e.message : "Could not send."),
  });
  if (locked && !data?.length) return null;
  return (
    <div className="mt-4 rounded-2xl border bg-background p-4">
      <div className="flex items-center gap-2 text-sm font-bold"><MessageCircle className="size-4 text-primary" /> Conversation with your manager</div>
      <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
        {!data?.length && <p className="py-2 text-xs text-muted-foreground">No messages yet. Ask your manager anything about this plan — messages are saved.</p>}
        {data?.map(m => (
          <div key={m.id} className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", m.sender_role === "employee" ? "ml-auto bg-primary text-primary-foreground" : "border bg-card")}>
            {m.kind === "reminder" && <div className="mb-0.5 text-[10px] font-bold uppercase opacity-80">Reminder</div>}
            <p className="whitespace-pre-wrap">{m.body}</p>
            <div className="mt-1 text-[10px] opacity-70">{new Date(m.created_at).toLocaleString()}</div>
          </div>
        ))}
      </div>
      {locked ? <p className="mt-2 text-xs text-muted-foreground">This plan is closed — the conversation is read-only.</p> : (
        <form className="mt-2 flex gap-2" onSubmit={e => { e.preventDefault(); if (text.trim()) post.mutate(); }}>
          <Textarea value={text} onChange={e => setText(e.target.value)} placeholder="Reply to your manager…" aria-label="Reply to your manager" rows={2} className="min-h-0 flex-1 resize-none" />
          <Button type="submit" size="icon" disabled={!text.trim() || post.isPending} aria-label="Send reply"><Send /></Button>
        </form>
      )}
    </div>
  );
}
