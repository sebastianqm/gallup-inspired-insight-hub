import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CheckCircle2, ChevronRight, Circle, Clock, Eye, EyeOff, MessageCircle, Search, Send, Sparkles, Users } from "lucide-react";
import { toast } from "sonner";
import { getMemberThread, postManagerMessage, sendReminder } from "@/lib/followup-actions.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getTeamPlanProgress, type MemberRow } from "@/lib/team.functions";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Label, Meter, Pill } from "./kit";
import { Hint } from "./Hint";

export const teamProgressQ = { queryKey: ["team-progress"], queryFn: () => getTeamPlanProgress(), refetchInterval: 30000 };

export function MemberCount({ planId }: { planId: string }) {
  const { data } = useQuery(teamProgressQ);
  const p = data?.plans[planId];
  const n = p?.members ?? data?.teamSize;
  if (n === undefined) return null;
  return <Pill help="Action plans are for the whole team. Everyone on your team takes part."><Users className="mr-1 inline size-3" />{n} employees in this plan</Pill>;
}

type Stage = "not_viewed" | "viewed" | "active" | "done";
const stageOf = (r: MemberRow): Stage => r.progress >= 1 ? "done" : r.completed > 0 ? "active" : r.viewedAt ? "viewed" : "not_viewed";
const stageMeta: Record<Stage, { label: string; cls: string; help: string }> = {
  not_viewed: { label: "Not viewed", cls: "bg-muted text-muted-foreground", help: "Hasn't opened the plan yet." },
  viewed: { label: "Viewed", cls: "bg-lavender text-lavender-foreground", help: "Opened the plan but hasn't finished an activity." },
  active: { label: "In progress", cls: "bg-peach text-peach-foreground", help: "Finished at least one activity." },
  done: { label: "All done", cls: "bg-mint text-mint-foreground", help: "Finished every activity in this plan." },
};
const FILTERS: { id: Stage | "all"; label: string }[] = [
  { id: "all", label: "Everyone" }, { id: "not_viewed", label: "Not viewed" }, { id: "viewed", label: "Viewed" }, { id: "active", label: "In progress" }, { id: "done", label: "All done" },
];
const pct = (v: number) => Math.round(v * 100);
const displayName = (r: MemberRow) => r.name ?? `Team member ${r.employeeId.replace(/^E0*/, "#")}`;
const initials = (r: MemberRow) => r.name ? r.name.split(" ").map(w => w[0]).join("").slice(0, 2) : r.employeeId.slice(-2);
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function Ring({ value, size = 44, stroke = 5, children }: { value: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" className="stroke-primary transition-all duration-700" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, value))} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function TeamProgress({ planId, readOnly = false }: { planId: string; readOnly?: boolean }) {
  const { data, isLoading } = useQuery(teamProgressQ);
  const [filter, setFilter] = useState<Stage | "all">("all");
  const [term, setTerm] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const p = data?.plans[planId];
  const counts = useMemo(() => {
    const c: Record<Stage, number> = { not_viewed: 0, viewed: 0, active: 0, done: 0 };
    p?.rows.forEach(r => { c[stageOf(r)]++; });
    return c;
  }, [p]);
  const remind = useMutation({
    mutationFn: (ids: string[]) => sendReminder({ data: { planId, employeeIds: ids } }),
    onSuccess: (r) => toast.success(`Reminder sent to ${r.sent} member${r.sent === 1 ? "" : "s"}.`),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not send the reminder."),
  });
  if (isLoading) return <div className="mt-5 h-40 animate-pulse rounded-2xl bg-muted/60" />;
  if (!p) return null;
  const rows = p.rows
    .filter(r => filter === "all" || stageOf(r) === filter)
    .filter(r => !term || `${displayName(r)} ${r.role}`.toLowerCase().includes(term.toLowerCase()));
  const open = p.rows.find(r => r.employeeId === openId) ?? null;

  return (
    <div className="mt-5 rounded-3xl border bg-background/70 p-5">
      <div className="flex flex-wrap items-center gap-5">
        <Ring value={p.teamProgress} size={84} stroke={8}><span className="font-display text-lg font-bold tabular-nums">{pct(p.teamProgress)}%</span></Ring>
        <div className="min-w-0 flex-1">
          <Label>Team progress</Label>
          <p className="mt-1 text-sm text-muted-foreground">{p.members} employees in this plan · {p.viewed} {p.viewed === 1 ? "has" : "have"} opened it · {p.total} activities each</p>
          {p.startsAt && <p className="mt-1 text-xs text-muted-foreground">Starts for everyone {new Date(p.startsAt).toLocaleString()} — or as soon as someone opens it.</p>}
        </div>
        <div className="grid w-full grid-cols-4 gap-2 sm:w-auto">
          {(Object.keys(stageMeta) as Stage[]).map(s => (
            <Hint key={s} text={stageMeta[s].help}>
              <button onClick={() => setFilter(filter === s ? "all" : s)} className={cn("rounded-2xl px-3 py-2 text-left transition hover:-translate-y-0.5", stageMeta[s].cls, filter === s && "ring-2 ring-primary")}>
                <div className="font-display text-xl font-bold tabular-nums">{counts[s]}</div>
                <div className="text-[11px] font-semibold">{stageMeta[s].label}</div>
              </button>
            </Hint>
          ))}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={term} onChange={e => setTerm(e.target.value)} placeholder="Find a team member" aria-label="Find a team member" className="h-9 rounded-full border bg-background pl-8 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        </div>
        {!readOnly && (() => { const pending = p.rows.filter(r => r.progress < 1).map(r => r.employeeId); return pending.length > 0 && (
          <Button size="sm" variant="outline" className="ml-auto rounded-full" disabled={remind.isPending} onClick={() => remind.mutate(pending)} help="Sends a friendly reminder (bell notification + a note in their chat) to everyone who hasn't finished."><BellRing /> Remind {pending.length} pending</Button>
        ); })()}
        {FILTERS.map(f => (
          <button key={f.id} onClick={() => setFilter(f.id)} className={cn("h-9 rounded-full px-3.5 text-xs font-semibold transition", filter === f.id ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70")}>{f.label}</button>
        ))}
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(r => {
          const st = stageOf(r);
          return (
            <button key={r.employeeId} onClick={() => setOpenId(r.employeeId)} className="group flex items-center gap-3 rounded-2xl border bg-card p-3 text-left transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Ring value={r.progress}><span className="text-xs font-bold uppercase">{initials(r)}</span></Ring>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{displayName(r)}</div>
                <div className="truncate text-xs text-muted-foreground">{r.role}</div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", stageMeta[st].cls)}>{stageMeta[st].label}</span>
                  <span className="text-[11px] tabular-nums text-muted-foreground">{r.completed}/{p.total}</span>
                </div>
              </div>
              <ChevronRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5" />
            </button>
          );
        })}
        {!rows.length && <p className="col-span-full py-6 text-center text-sm text-muted-foreground">No one matches this filter.</p>}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Progress shows participation in plan activities. Individual survey answers stay private.</p>

      <Sheet open={!!open} onOpenChange={o => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {open && <MemberDetail r={open} total={p.total} planId={planId} readOnly={readOnly} onRemind={() => remind.mutate([open.employeeId])} reminding={remind.isPending} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function MemberDetail({ r, total, planId, readOnly, onRemind, reminding }: { r: MemberRow; total: number; planId: string; readOnly: boolean; onRemind: () => void; reminding: boolean }) {
  const st = stageOf(r);
  const next = r.steps.find(s => !s.doneAt);
  const minutesLeft = r.steps.filter(s => !s.doneAt).reduce((a, s) => a + (s.minutes ?? 0), 0);
  return (
    <div>
      <SheetHeader className="items-center text-center">
        <Ring value={r.progress} size={96} stroke={8}><span className="font-display text-2xl font-bold uppercase">{initials(r)}</span></Ring>
        <SheetTitle className="mt-2 font-display text-2xl">{displayName(r)}</SheetTitle>
        <SheetDescription>{r.role}</SheetDescription>
        <span className={cn("mt-1 rounded-full px-3 py-1 text-xs font-bold", stageMeta[st].cls)}>{stageMeta[st].label}</span>
      </SheetHeader>

      <div className="mt-6 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-mint p-3 text-mint-foreground"><div className="font-display text-xl font-bold tabular-nums">{pct(r.progress)}%</div><div className="text-[11px] font-semibold">Progress</div></div>
        <div className="rounded-2xl bg-lavender p-3 text-lavender-foreground"><div className="font-display text-xl font-bold tabular-nums">{r.completed}/{total}</div><div className="text-[11px] font-semibold">Activities</div></div>
        <div className="rounded-2xl bg-peach p-3 text-peach-foreground"><div className="font-display text-xl font-bold tabular-nums">{minutesLeft}</div><div className="text-[11px] font-semibold">Min. left</div></div>
      </div>

      <div className="mt-5 flex items-center gap-3 rounded-2xl border p-3 text-sm">
        {r.viewedAt ? <Eye className="size-4 text-primary" /> : <EyeOff className="size-4 text-muted-foreground" />}
        <span>{r.viewedAt ? `Opened the plan on ${new Date(r.viewedAt).toLocaleString()}` : "Hasn't opened the plan yet"}</span>
      </div>

      <div className="mt-6">
        <Label>Activity timeline</Label>
        <ol className="relative mt-3 space-y-4 border-l-2 border-muted pl-5">
          {r.steps.map(s => (
            <li key={s.blockId} className="relative">
              <span className="absolute -left-[29px] top-0.5 grid size-5 place-items-center rounded-full bg-background">
                {s.doneAt ? <CheckCircle2 className="size-5 text-primary" /> : <Circle className="size-5 text-muted-foreground" />}
              </span>
              <div className={cn("text-sm font-semibold", !s.doneAt && "text-muted-foreground")}>{s.name}</div>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                {s.minutes != null && <span className="inline-flex items-center gap-1"><Clock className="size-3" />{s.minutes} min</span>}
                <span>{s.doneAt ? `Done ${when(s.doneAt)}` : "Not done yet"}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-6 rounded-2xl bg-secondary p-4 text-sm">
        <div className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-primary" /> Suggested next step</div>
        <p className="mt-1 text-muted-foreground">
          {st === "done" ? "Everything's done. Recognize their part in your next huddle." : !r.viewedAt ? "Check in personally and invite them to open the team plan." : next ? `Help them get to “${next.name}”.` : "Keep the momentum going."}
        </p>
      </div>

      {!readOnly && st !== "done" && <Button className="mt-4 w-full" variant="outline" disabled={reminding} onClick={onRemind}><BellRing /> Send a reminder</Button>}

      <Thread planId={planId} employeeId={r.employeeId} name={displayName(r)} readOnly={readOnly} />

      <div className="mt-6">
        <Label>About</Label>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl bg-muted/60 p-2.5"><dt className="text-[11px] text-muted-foreground">Time on team</dt><dd className="font-semibold">{r.tenure}</dd></div>
          {r.workMode && <div className="rounded-xl bg-muted/60 p-2.5"><dt className="text-[11px] text-muted-foreground">Work mode</dt><dd className="font-semibold">{r.workMode}</dd></div>}
          {r.employment && <div className="rounded-xl bg-muted/60 p-2.5"><dt className="text-[11px] text-muted-foreground">Schedule</dt><dd className="font-semibold">{r.employment}</dd></div>}
        </dl>
      </div>
      <p className="mt-6 text-xs text-muted-foreground">Shows participation only. Individual survey answers are never shown.</p>
    </div>
  );
}

/** Permanent 1:1 conversation between the manager and one member, per plan. */
function Thread({ planId, employeeId, name, readOnly }: { planId: string; employeeId: string; name: string; readOnly: boolean }) {
  const qc = useQueryClient();
  const key = ["member-thread", planId, employeeId];
  const { data } = useQuery({ queryKey: key, queryFn: () => getMemberThread({ data: { planId, employeeId } }), refetchInterval: 10000 });
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [data?.length]);
  const post = useMutation({
    mutationFn: () => postManagerMessage({ data: { planId, employeeId, body: text } }),
    onSuccess: () => { setText(""); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not send the message."),
  });
  return (
    <div className="mt-6">
      <Label><MessageCircle className="mr-1 inline size-3.5" />Conversation with {name}</Label>
      <div className="mt-2 max-h-72 space-y-2 overflow-y-auto rounded-2xl border bg-muted/30 p-3">
        {!data?.length && <p className="py-4 text-center text-xs text-muted-foreground">No messages yet. Messages are saved permanently for this plan.</p>}
        {data?.map(m => (
          <div key={m.id} className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", m.sender_role === "manager" ? "ml-auto bg-primary text-primary-foreground" : "bg-card border")}>
            {m.kind === "reminder" && <div className="mb-0.5 text-[10px] font-bold uppercase opacity-80">Reminder</div>}
            <p className="whitespace-pre-wrap">{m.body}</p>
            <div className="mt-1 text-[10px] opacity-70">{new Date(m.created_at).toLocaleString()}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {readOnly ? <p className="mt-2 text-xs text-muted-foreground">This plan is closed — the conversation is kept read-only.</p> : (
        <form className="mt-2 flex gap-2" onSubmit={e => { e.preventDefault(); if (text.trim()) post.mutate(); }}>
          <Textarea value={text} onChange={e => setText(e.target.value)} placeholder={`Write to ${name}…`} aria-label={`Message to ${name}`} rows={2} className="min-h-0 flex-1 resize-none" />
          <Button type="submit" size="icon" disabled={!text.trim() || post.isPending} aria-label="Send message"><Send /></Button>
        </form>
      )}
    </div>
  );
}
