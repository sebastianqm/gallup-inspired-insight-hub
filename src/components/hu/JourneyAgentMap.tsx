import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Pill } from "@/components/hu/kit";
import { CoachPortrait } from "./CoachPortrait";

export type UsageRow = { id: string; agent: string; status: string; created_at: string; input_tokens: number | null; output_tokens: number | null; latency_ms: number | null; provider: string; model: string | null; trace_id: string | null; user_id: string; cost: number | null };
type Agent = { id: string; icon: string; label: string; sub: string; x: number; y: number };
export const MAP_AGENTS: Agent[] = [
  { id: "orchestrator", icon: "🧭", label: "Orchestrator", sub: "Routes only", x: 40, y: 50 },
  { id: "data", icon: "📊", label: "Data agent", sub: "Read-only SQL", x: 80, y: 15 },
  { id: "evidence", icon: "📚", label: "Evidence + Explainer", sub: "Approved sources", x: 80, y: 50 },
  { id: "coach", icon: "💬", label: "Coach", sub: "Block-bounded", x: 80, y: 85 },
];
const LIVE_MS = 120000;
const tokens = (u: UsageRow) => (u.input_tokens ?? 0) + (u.output_tokens ?? 0);

function stats(rows: UsageRow[]) {
  const last = rows[0];
  const running = rows.some(r => r.status === "running" && Date.now() - new Date(r.created_at).getTime() < 300000);
  const live = !!last && Date.now() - new Date(last.created_at).getTime() < LIVE_MS;
  const lat = rows.map(r => r.latency_ms).filter((n): n is number => typeof n === "number");
  return { last, running, live, calls: rows.length, tokens: rows.reduce((a, r) => a + tokens(r), 0), avg: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null, failed: rows.filter(r => r.status === "failed").length };
}

/** Visual agent map with legend, hover live preview and click-to-open detail. */
export function JourneyAgentMap({ usage, names }: { usage: UsageRow[]; names: Record<string, string> }) {
  const [open, setOpen] = useState<string | null>(null);
  const by = (id: string) => usage.filter(u => u.agent === id);
  const max = Math.max(1, ...MAP_AGENTS.map(a => by(a.id).length));
  const openAgent = MAP_AGENTS.find(a => a.id === open);
  const openRows = open ? by(open) : [];
  return <section className="mb-8 rounded-3xl border bg-card p-6">
    <h2 className="font-display text-xl font-bold">Agent map</h2>
    <p className="mb-4 text-sm text-muted-foreground">Hover an agent for a live preview; click it for details.</p>
    <div className="grid gap-6 lg:grid-cols-[1fr_220px]">
      <div className="relative h-80 w-full">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <style>{`.flow{stroke-dasharray:2 2;animation:flow 1s linear infinite}@keyframes flow{to{stroke-dashoffset:-8}}`}</style>
          <line x1={8} y1={50} x2={40} y2={50} stroke="var(--primary)" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
          {MAP_AGENTS.slice(1).map(a => { const s = stats(by(a.id)); return <path key={a.id} d={`M40,50 C60,50 60,${a.y} 80,${a.y}`} fill="none" stroke={s.calls ? "var(--primary)" : "var(--border)"} strokeWidth={s.calls ? 1.5 + (s.calls / max) * 5 : 1.5} vectorEffect="non-scaling-stroke" opacity={s.calls ? 0.8 : 0.6} className={s.live ? "flow" : undefined} />; })}
        </svg>
        <div className="absolute -translate-x-1/2 -translate-y-1/2 rounded-2xl border bg-background px-3 py-2 text-center text-sm" style={{ left: "8%", top: "50%" }}><div className="text-xl">🙋</div><b>Users</b></div>
        {MAP_AGENTS.map(a => { const s = stats(by(a.id)); return <HoverCard key={a.id} openDelay={100}>
          <HoverCardTrigger asChild>
            <button onClick={() => setOpen(a.id)} aria-label={`${a.label} details`} className={`absolute w-40 -translate-x-1/2 -translate-y-1/2 rounded-2xl border p-3 text-left transition hover:scale-105 hover:shadow-lg ${s.running || s.live ? "border-primary bg-mint text-mint-foreground" : s.failed ? "border-destructive bg-background" : "bg-background"}`} style={{ left: `${a.x}%`, top: `${a.y}%` }}>
              <div className="flex items-center gap-2 font-bold">{a.id === "coach" ? <CoachPortrait className="size-5" label={false} /> : a.icon} {a.label}{(s.running || s.live) && <span className="ml-auto size-2 animate-pulse rounded-full bg-primary" />}</div>
              {a.id === "coach" && <span className="text-xs">AI coach</span>}
              <div className="text-xs opacity-75">{a.sub} · {s.calls} calls</div>
            </button>
          </HoverCardTrigger>
          <HoverCardContent className="w-72">
            <div className="mb-2 flex items-center justify-between">{a.id === "coach" ? <CoachPortrait /> : <b>{a.icon} {a.label}</b>}<Pill tone={s.running ? "ok" : "soft"}>{s.running ? "Working…" : s.live ? "Just active" : "Idle"}</Pill></div>
            {s.last ? <div className="space-y-1 text-sm">
              <div className="rounded-lg bg-muted p-2"><div className="text-xs text-muted-foreground">Now / last action</div><div>{s.last.status} · {names[s.last.user_id] ?? "User"}</div><div className="text-xs text-muted-foreground">{new Date(s.last.created_at).toLocaleTimeString()} · {s.last.provider}{s.last.model ? ` / ${s.last.model}` : ""}</div></div>
              <div className="flex justify-between"><span>Calls</span><b>{s.calls}</b></div>
              <div className="flex justify-between"><span>Tokens</span><b>{s.tokens.toLocaleString()}</b></div>
              <div className="flex justify-between"><span>Avg time</span><b>{s.avg === null ? "—" : `${s.avg} ms`}</b></div>
              <div className="pt-1 text-xs text-muted-foreground">Click for full detail</div>
            </div> : <p className="text-sm text-muted-foreground">No activity in this selection yet.</p>}
          </HoverCardContent>
        </HoverCard>; })}
      </div>
      <div className="rounded-2xl border p-4 text-sm">
        <h3 className="mb-3 font-bold">Legend</h3>
        <ul className="space-y-3">
          <li className="flex items-center gap-3"><svg width="36" height="8"><line x1="0" y1="4" x2="36" y2="4" stroke="var(--primary)" strokeWidth="3" strokeDasharray="5 4" /></svg>Live flow (last 2 min)</li>
          <li className="flex items-center gap-3"><svg width="36" height="10"><line x1="0" y1="5" x2="36" y2="5" stroke="var(--primary)" strokeWidth="7" /></svg>Thicker = more calls</li>
          <li className="flex items-center gap-3"><svg width="36" height="8"><line x1="0" y1="4" x2="36" y2="4" stroke="var(--border)" strokeWidth="2" /></svg>No calls</li>
          <li className="flex items-center gap-3"><span className="h-5 w-9 rounded-md border border-primary bg-mint" />Agent working / active</li>
          <li className="flex items-center gap-3"><span className="h-5 w-9 rounded-md border bg-background" />Agent idle</li>
          <li className="flex items-center gap-3"><span className="h-5 w-9 rounded-md border border-destructive bg-background" />Had failures</li>
          <li className="flex items-center gap-3"><span className="size-2 animate-pulse rounded-full bg-primary" />Pulsing dot = live now</li>
        </ul>
      </div>
    </div>
    <Dialog open={!!open} onOpenChange={o => !o && setOpen(null)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{openAgent?.id === "coach" ? <CoachPortrait /> : <>{openAgent?.icon} {openAgent?.label}</>}</DialogTitle><DialogDescription>{openAgent?.sub} · live activity for this selection</DialogDescription></DialogHeader>
        {(() => { const s = stats(openRows); return <div className="grid grid-cols-4 gap-2 text-center">{[["Calls", s.calls], ["Tokens", s.tokens.toLocaleString()], ["Avg time", s.avg === null ? "—" : `${s.avg} ms`], ["Failed", s.failed]].map(([l, v]) => <div key={l} className="rounded-xl bg-muted p-3"><div className="text-xs text-muted-foreground">{l}</div><div className="text-lg font-bold">{v}</div></div>)}</div>; })()}
        <div className="max-h-80 space-y-1 overflow-y-auto">{openRows.length === 0 ? <p className="text-sm text-muted-foreground">No calls yet.</p> : openRows.slice(0, 30).map(r => <div key={r.id} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm"><span className="w-20 text-xs text-muted-foreground">{new Date(r.created_at).toLocaleTimeString()}</span><span className="font-semibold">{names[r.user_id] ?? "User"}</span><Pill tone={r.status === "failed" ? "bad" : r.status === "running" ? "ok" : "soft"}>{r.status}</Pill><span className="text-xs">{r.provider}{r.model ? ` / ${r.model}` : ""}</span><span className="ml-auto tabular-nums">{tokens(r).toLocaleString()} tok</span>{r.trace_id && <Link to="/audit" search={{ q: r.trace_id }} className="text-primary underline">Trace</Link>}</div>)}</div>
      </DialogContent>
    </Dialog>
  </section>;
}
